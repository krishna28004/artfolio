-- M3 review artifact. Do not run against a hosted project without rollout approval.
-- Run in a transaction after stage 1 and before opening artist writes.
-- In that transaction, set artfolio.founder_user_id to the independently verified
-- Auth UUID and artfolio.founder_email to the confirmed email (transaction-local).
-- The exact artwork list below is the reviewed 6 November 2026 inventory.
DO $$
DECLARE
  founder_id uuid := nullif(current_setting('artfolio.founder_user_id', true), '')::uuid;
  founder_email text := nullif(current_setting('artfolio.founder_email', true), '');
  expected_ids constant text[] := ARRAY[
    'behind-the-lens', 'chrome-elegy', 'luminous-veil', 'monsoon-child',
    'radiant-spirit', 'sorcerer-supreme', 'sovereign-gaze', 'tears-in-the-rain',
    'the-curious-mr-bean', 'the-dreamer'
  ];
  matched_owners integer;
  updated_rows integer;
BEGIN
  PERFORM 1 FROM auth.users
  WHERE id = founder_id AND email = founder_email AND email_confirmed_at IS NOT NULL
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Founder Auth identity does not match the confirmed account';
  END IF;

  LOCK TABLE public.artworks IN SHARE ROW EXCLUSIVE MODE;
  IF (SELECT array_agg(id ORDER BY id COLLATE "C") FROM public.artworks)
      IS DISTINCT FROM expected_ids THEN
    RAISE EXCEPTION 'Artwork IDs differ from the reviewed founder inventory';
  END IF;

  SELECT count(*) INTO matched_owners FROM public.artworks WHERE owner_user_id = founder_id;
  IF matched_owners = cardinality(expected_ids) THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.artworks WHERE owner_user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Existing artwork ownership requires review before backfill';
  END IF;

  UPDATE public.artworks SET owner_user_id = founder_id WHERE id = ANY(expected_ids);
  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  IF updated_rows <> cardinality(expected_ids) THEN
    RAISE EXCEPTION 'Unexpected number of founder artworks updated';
  END IF;
END $$;
