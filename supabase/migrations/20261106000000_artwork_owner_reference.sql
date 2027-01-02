-- M3 stage 1: additive artwork owner reference only.
-- Draft for isolated rehearsal. Do not apply to Production or Rehearsal until
-- the recovery and migration-history gates are cleared.
-- No owner backfill, client write grant, or RLS policy change is included.

DO $$
BEGIN
  IF to_regclass('public.artworks') IS NULL OR
     to_regclass('public.artist_access') IS NULL THEN
    RAISE EXCEPTION 'M3 requires the existing artworks table and M2 artist access';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'public.artworks'::regclass
      AND attname = 'owner_user_id' AND attnum > 0 AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Artwork owner reference already exists; inspect the execution ledger';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'public.artworks'::regclass
      AND attname = 'publication_status' AND attnum > 0 AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Artwork publication state is required before M3';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.artworks'::regclass) THEN
    RAISE EXCEPTION 'Artwork RLS is required before M3';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(ARRAY['anon', 'authenticated']) AS client(role_name)
    WHERE has_table_privilege(client.role_name, 'public.artworks', 'SELECT, DELETE, TRUNCATE, TRIGGER')
       OR has_any_column_privilege(client.role_name, 'public.artworks', 'INSERT, UPDATE')
  ) THEN
    RAISE EXCEPTION 'Unexpected client artwork grant; inspect before M3';
  END IF;

  ALTER TABLE public.artworks
    ADD COLUMN owner_user_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT;

  CREATE INDEX artworks_owner_user_id_idx ON public.artworks(owner_user_id)
    WHERE owner_user_id IS NOT NULL;

  COMMENT ON COLUMN public.artworks.owner_user_id IS
    'Authoritative Auth owner. Nullable until guarded founder backfill and artist isolation are verified.';
END $$;
