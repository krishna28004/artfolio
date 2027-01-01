-- Forward only. Rehearse against the deployment baseline before applying.
BEGIN;
ALTER TABLE public.artist_profiles ADD COLUMN moderation_hidden boolean NOT NULL DEFAULT false;
-- The artist's existing column-level INSERT and UPDATE grants deliberately exclude this field.
ALTER TABLE public.artist_profiles ADD CONSTRAINT artist_profile_moderation_hold
  CHECK (NOT (moderation_hidden AND is_public));

CREATE FUNCTION artfolio_private.hold_reported_profile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.artist_profiles SET is_public = false, moderation_hidden = true
    WHERE user_id = NEW.artist_user_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION artfolio_private.hold_reported_profile() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER hold_reported_profile AFTER UPDATE OF status ON public.artist_profile_reports
  FOR EACH ROW WHEN (OLD.status = 'open' AND NEW.status = 'profile_hidden')
  EXECUTE FUNCTION artfolio_private.hold_reported_profile();

-- The existing profile preparation trigger requires service-role claims. Do not
-- bypass it for data updates. Require explicit reconciliation of historical cases.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.artist_profile_reports WHERE status='profile_hidden') THEN
    RAISE EXCEPTION 'Historical profile decisions require reviewed reconciliation before rollout';
  END IF;
END;
$$;

CREATE FUNCTION public.release_artist_profile_hold(p_artist uuid, p_actor uuid, p_reason text, p_revision timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS (
    SELECT 1 FROM public.platform_admin_grants WHERE user_id=p_actor AND role='super_admin' AND active
  ) THEN RAISE EXCEPTION 'Platform authority required' USING ERRCODE='42501'; END IF;
  IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Review reason required' USING ERRCODE='22023';
  END IF;
  UPDATE public.artist_profiles SET moderation_hidden=false, is_public=false
    WHERE user_id=p_artist AND moderation_hidden AND updated_at=p_revision;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile changed or no active hold' USING ERRCODE='P0002'; END IF;
  INSERT INTO public.audit_logs(actor, action, target_type, target_id, metadata)
    VALUES ('admin:' || p_actor::text, 'artist_profile_hold_released', 'artist_profile',
      p_artist::text, jsonb_build_object('review_reason', btrim(p_reason)));
END;
$$;
REVOKE ALL ON FUNCTION public.release_artist_profile_hold(uuid,uuid,text,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_artist_profile_hold(uuid,uuid,text,timestamptz) TO service_role;
COMMIT;
