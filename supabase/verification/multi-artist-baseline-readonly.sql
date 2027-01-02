-- M1 manual handoff: run ONLY in the Artfolio project already confirmed in Dashboard.
-- No writes, DDL, role changes, object paths, emails, keys, tokens, or user IDs.
-- Copy the single baseline JSON result for reconciliation. Does not authorize migrations.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '20s';
WITH public_tables AS (
  SELECT c.oid, c.relname, c.relrowsecurity, c.relforcerowsecurity
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p')
), inventory AS (
  SELECT 'execution' AS section, jsonb_build_object(
    'role',current_user,'read_only',current_setting('transaction_read_only'),
    'captured_at',now()) AS data
  UNION ALL
  SELECT 'migration_versions',coalesce(jsonb_agg(version ORDER BY version),'[]'::jsonb)
    FROM supabase_migrations.schema_migrations
  UNION ALL
  SELECT 'tables',coalesce(jsonb_agg(jsonb_build_object(
    'table',relname,'rls',relrowsecurity,'forced',relforcerowsecurity) ORDER BY relname),'[]'::jsonb)
    FROM public_tables
  UNION ALL
  SELECT 'columns',coalesce(jsonb_agg(jsonb_build_object(
    'table',table_name,'column',column_name,'type',udt_name,'nullable',is_nullable)
    ORDER BY table_name,ordinal_position),'[]'::jsonb)
    FROM information_schema.columns WHERE table_schema='public'
  UNION ALL
  SELECT 'constraints',coalesce(jsonb_agg(jsonb_build_object(
    'table',t.relname,'name',k.conname,'type',k.contype,
    'definition',pg_get_constraintdef(k.oid)) ORDER BY t.relname,k.conname),'[]'::jsonb)
    FROM pg_constraint k JOIN public_tables t ON t.oid=k.conrelid
  UNION ALL
  SELECT 'indexes',coalesce(jsonb_agg(jsonb_build_object(
    'table',tablename,'name',indexname,'definition',indexdef)
    ORDER BY tablename,indexname),'[]'::jsonb)
    FROM pg_indexes WHERE schemaname='public'
  UNION ALL
  SELECT 'triggers',coalesce(jsonb_agg(jsonb_build_object(
    'table',c.relname,'name',t.tgname,'function',p.proname,'function_schema',n.nspname)
    ORDER BY c.relname,t.tgname),'[]'::jsonb)
    FROM pg_trigger t JOIN public_tables c ON c.oid=t.tgrelid
    JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE NOT t.tgisinternal
  UNION ALL
  SELECT 'policies',coalesce(jsonb_agg(jsonb_build_object(
    'schema',schemaname,'table',tablename,'name',policyname,'mode',permissive,
    'roles',roles,'command',cmd,'has_using',qual IS NOT NULL,
    'has_check',with_check IS NOT NULL,
    'broad_using',lower(btrim(coalesce(qual,''))) IN ('true','(true)'),
    'broad_check',lower(btrim(coalesce(with_check,''))) IN ('true','(true)'))
    ORDER BY schemaname,tablename,policyname),'[]'::jsonb)
    FROM pg_policies WHERE schemaname IN ('public','storage')
  UNION ALL
  SELECT 'effective_table_access',coalesce(jsonb_agg(jsonb_build_object(
    'role',r.rolname,'table',t.relname,
    'select',has_table_privilege(r.oid,t.oid,'SELECT'),
    'insert',has_table_privilege(r.oid,t.oid,'INSERT'),
    'update',has_table_privilege(r.oid,t.oid,'UPDATE'),
    'delete',has_table_privilege(r.oid,t.oid,'DELETE')) ORDER BY r.rolname,t.relname),'[]'::jsonb)
    FROM pg_roles r CROSS JOIN public_tables t
    WHERE r.rolname IN ('anon','authenticated','service_role')
  UNION ALL
  SELECT 'effective_column_access',coalesce(jsonb_agg(jsonb_build_object(
    'role',r.rolname,'table',t.relname,'column',a.attname,
    'select',has_column_privilege(r.oid,t.oid,a.attnum,'SELECT'),
    'insert',has_column_privilege(r.oid,t.oid,a.attnum,'INSERT'),
    'update',has_column_privilege(r.oid,t.oid,a.attnum,'UPDATE'))
    ORDER BY r.rolname,t.relname,a.attnum),'[]'::jsonb)
    FROM pg_roles r CROSS JOIN public_tables t JOIN pg_attribute a ON a.attrelid=t.oid
    WHERE r.rolname IN ('anon','authenticated') AND a.attnum>0 AND NOT a.attisdropped
  UNION ALL
  SELECT 'functions',coalesce(jsonb_agg(jsonb_build_object(
    'schema',n.nspname,'signature',p.oid::regprocedure::text,'security_definer',p.prosecdef,
    'settings',p.proconfig,'owner',pg_get_userbyid(p.proowner),
    'anon_execute',has_function_privilege('anon',p.oid,'EXECUTE'),
    'authenticated_execute',has_function_privilege('authenticated',p.oid,'EXECUTE'),
    'service_execute',has_function_privilege('service_role',p.oid,'EXECUTE'))
    ORDER BY n.nspname,p.oid::regprocedure::text),'[]'::jsonb)
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname IN ('public','artfolio_private')
  UNION ALL
  SELECT 'buckets',coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id,'public',b.public,'size_limit',b.file_size_limit,'mime_types',b.allowed_mime_types,
    'object_count',(SELECT count(*) FROM storage.objects o WHERE o.bucket_id=b.id)) ORDER BY b.id),'[]'::jsonb)
    FROM storage.buckets b
  UNION ALL
  SELECT 'record_counts',jsonb_build_object(
    'artworks',(SELECT count(*) FROM public.artworks),
    'commissions',(SELECT count(*) FROM public.commissions),
    'payments',(SELECT count(*) FROM public.payments),
    'refunds',(SELECT count(*) FROM public.commission_refunds),
    'legacy_users',(SELECT count(*) FROM public.users),
    'auth_users',(SELECT count(*) FROM auth.users),
    'confirmed_auth_users',(SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NOT NULL),
    'legacy_users_matching_auth',(SELECT count(*) FROM public.users u JOIN auth.users a ON a.id=u.id))
  UNION ALL
  SELECT 'publication_counts',coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (
    SELECT publication_status,sale_status,count(*) AS count FROM public.artworks
    GROUP BY publication_status,sale_status ORDER BY publication_status,sale_status
  ) x
  UNION ALL
  SELECT 'slot_collisions',jsonb_build_object(
    'active',(SELECT count(*) FROM (SELECT wall_identifier FROM public.artworks
      WHERE publication_status<>'archived' AND wall_identifier IS NOT NULL
      GROUP BY wall_identifier HAVING count(*)>1) a),
    'draft',(SELECT count(*) FROM (SELECT draft_wall_identifier FROM public.artworks
      WHERE publication_status<>'archived' AND draft_wall_identifier IS NOT NULL
      GROUP BY draft_wall_identifier HAVING count(*)>1) d))
)
SELECT jsonb_object_agg(section,data) AS baseline FROM inventory;
COMMIT;
