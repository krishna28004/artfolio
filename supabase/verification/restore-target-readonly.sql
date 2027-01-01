-- M1R: run ONLY after confirming Dashboard project is artfolio-rehearsal.
-- SQL alone does not prove the Dashboard project reference or branch.
-- Inspect existing target before approving any reset or restore. No row data or secrets.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '20s';
WITH public_tables AS (
  SELECT c.oid,c.relname,c.relrowsecurity
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind IN ('r','p')
), table_counts AS (
  SELECT relname,relrowsecurity,
    ((xpath('//row_count/text()',query_to_xml(
      format('SELECT count(*) AS row_count FROM public.%I',relname),
      false,true,'')))[1]::text)::bigint AS row_count
  FROM public_tables
), optional_resources(schema_name,table_name) AS (
  VALUES ('auth','users'),('auth','identities'),('auth','sessions'),
    ('auth','mfa_factors'),('cron','job'),('supabase_functions','hooks')
), resource_counts AS (
  SELECT schema_name,table_name,
    to_regclass(format('%I.%I',schema_name,table_name)) IS NOT NULL AS exists,
    CASE WHEN to_regclass(format('%I.%I',schema_name,table_name)) IS NOT NULL THEN
      ((xpath('//row_count/text()',query_to_xml(
        format('SELECT count(*) AS row_count FROM %I.%I',schema_name,table_name),
        false,true,'')))[1]::text)::bigint
    ELSE NULL END AS row_count
  FROM optional_resources
), sections AS (
  SELECT 'execution' AS section,jsonb_build_object(
    'role',current_user,'read_only',current_setting('transaction_read_only'),
    'server_version',current_setting('server_version'),'captured_at',now()) AS data
  UNION ALL
  SELECT 'public_table_exact_counts',coalesce(jsonb_agg(jsonb_build_object(
    'table',relname,'rls',relrowsecurity,'count',row_count) ORDER BY relname),'[]'::jsonb)
    FROM table_counts
  UNION ALL
  SELECT 'auth_and_automation_counts',coalesce(jsonb_agg(to_jsonb(r)
    ORDER BY schema_name,table_name),'[]'::jsonb) FROM resource_counts r
  UNION ALL
  SELECT 'storage',coalesce(jsonb_agg(jsonb_build_object(
    'bucket',b.id,'public',b.public,'size_limit',b.file_size_limit,
    'mime_types',b.allowed_mime_types,
    'object_count',(SELECT count(*) FROM storage.objects o WHERE o.bucket_id=b.id))
    ORDER BY b.id),'[]'::jsonb) FROM storage.buckets b
  UNION ALL
  SELECT 'migration_history',jsonb_build_object(
    'exists',to_regclass('supabase_migrations.schema_migrations') IS NOT NULL,
    'versions_xml',CASE WHEN to_regclass('supabase_migrations.schema_migrations') IS NOT NULL
      THEN query_to_xml('SELECT version FROM supabase_migrations.schema_migrations ORDER BY version',false,true,'')::text
      ELSE NULL END)
  UNION ALL
  SELECT 'policy_overview',coalesce(jsonb_agg(jsonb_build_object(
    'schema',schemaname,'table',tablename,'name',policyname,
    'mode',permissive,'roles',roles,'command',cmd)
    ORDER BY schemaname,tablename,policyname),'[]'::jsonb)
    FROM pg_policies WHERE schemaname IN ('public','storage')
  UNION ALL
  SELECT 'extensions',coalesce(jsonb_agg(jsonb_build_object(
    'name',extname,'version',extversion) ORDER BY extname),'[]'::jsonb) FROM pg_extension
)
SELECT jsonb_object_agg(section,data) AS restore_target_inventory FROM sections;
COMMIT;
