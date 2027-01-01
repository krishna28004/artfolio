-- Artist-owned public profile text and a minimal report/review path.
-- Local forward migration only. Keep profile publishing closed until the
-- migration is rehearsed and the matching application release is ready.

CREATE TABLE public.artist_profiles (
  user_id uuid PRIMARY KEY REFERENCES public.artist_access(user_id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 80),
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 2000),
  website_url text CHECK (website_url IS NULL OR (char_length(website_url) <= 500 AND website_url ~* '^https://[^[:space:]]+$')),
  instagram_handle text CHECK (instagram_handle IS NULL OR instagram_handle ~ '^@?[A-Za-z0-9._]{1,30}$'),
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 3 AND 80)
);

CREATE TABLE public.artist_profile_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  artist_user_id uuid NOT NULL REFERENCES public.artist_profiles(user_id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('impersonation','copyright','inappropriate','spam','other')),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','dismissed','profile_hidden')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id),
  review_reason text,
  CHECK ((status = 'open' AND reviewed_at IS NULL AND reviewed_by IS NULL AND review_reason IS NULL)
      OR (status <> 'open' AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL
          AND review_reason IS NOT NULL AND char_length(btrim(review_reason)) BETWEEN 3 AND 1000)),
  CHECK (reporter_user_id <> artist_user_id)
);
CREATE UNIQUE INDEX artist_profile_reports_one_open_per_reporter
  ON public.artist_profile_reports(reporter_user_id, artist_user_id) WHERE status = 'open';
CREATE INDEX artist_profile_reports_queue ON public.artist_profile_reports(created_at, id) WHERE status = 'open';

DO $$
BEGIN
  CREATE TABLE artfolio_private.artist_profile_settings (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    enabled boolean NOT NULL DEFAULT false
  );
  REVOKE ALL ON artfolio_private.artist_profile_settings FROM PUBLIC, anon, authenticated, service_role;
  INSERT INTO artfolio_private.artist_profile_settings DEFAULT VALUES;

  CREATE FUNCTION artfolio_private.can_manage_artist_profile() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $function$
    SELECT EXISTS (SELECT 1 FROM artfolio_private.artist_profile_settings WHERE singleton AND enabled)
      AND EXISTS (SELECT 1 FROM public.artist_access WHERE user_id = auth.uid() AND status = 'active');
  $function$;
  REVOKE ALL ON FUNCTION artfolio_private.can_manage_artist_profile() FROM PUBLIC, anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION artfolio_private.can_manage_artist_profile() TO authenticated;

  CREATE FUNCTION artfolio_private.is_active_artist(p_user_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $function$
    SELECT EXISTS (SELECT 1 FROM public.artist_access WHERE user_id = p_user_id AND status = 'active');
  $function$;
  REVOKE ALL ON FUNCTION artfolio_private.is_active_artist(uuid) FROM PUBLIC, anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION artfolio_private.is_active_artist(uuid) TO anon, authenticated;

  CREATE FUNCTION artfolio_private.prepare_artist_profile() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
  DECLARE v_name text;
  BEGIN
    IF auth.role() = 'service_role' THEN
      NEW.updated_at := now();
      RETURN NEW;
    END IF;
    IF auth.role() <> 'authenticated' OR auth.uid() IS NULL OR NEW.user_id <> auth.uid()
      OR NOT artfolio_private.can_manage_artist_profile() THEN
      RAISE EXCEPTION 'Active artist profile access required' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'INSERT' THEN
      NEW.user_id := auth.uid();
      IF NEW.slug IS NULL OR btrim(NEW.slug) = '' THEN
        SELECT display_name INTO v_name FROM public.member_profiles WHERE user_id = auth.uid();
        NEW.slug := coalesce(nullif(trim(both '-' from regexp_replace(lower(coalesce(v_name, 'artist')), '[^a-z0-9]+', '-', 'g')), ''), 'artist')
          || '-' || left(replace(auth.uid()::text, '-', ''), 10);
      END IF;
    ELSIF NEW.user_id <> OLD.user_id OR NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'Profile identity is immutable' USING ERRCODE = '42501';
    END IF;
    NEW.display_name := btrim(NEW.display_name);
    NEW.slug := trim(both '-' from regexp_replace(lower(btrim(NEW.slug)), '[^a-z0-9]+', '-', 'g'));
    NEW.website_url := nullif(btrim(NEW.website_url), '');
    NEW.instagram_handle := nullif(btrim(NEW.instagram_handle), '');
    NEW.updated_at := now();
    RETURN NEW;
  END;
  $function$;
  REVOKE ALL ON FUNCTION artfolio_private.prepare_artist_profile() FROM PUBLIC, anon, authenticated, service_role;
  CREATE TRIGGER prepare_artist_profile BEFORE INSERT OR UPDATE ON public.artist_profiles
    FOR EACH ROW EXECUTE FUNCTION artfolio_private.prepare_artist_profile();

  CREATE FUNCTION artfolio_private.audit_artist_profile_report() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
  BEGIN
    IF NEW.status <> OLD.status THEN
      INSERT INTO public.audit_logs(actor, action, target_type, target_id, metadata)
      VALUES ('admin:' || NEW.reviewed_by::text, 'artist_profile_report_' || NEW.status,
        'artist_profile', NEW.artist_user_id::text,
        jsonb_build_object('report_id', NEW.id, 'review_reason', NEW.review_reason));
    END IF;
    RETURN NEW;
  END;
  $function$;
  REVOKE ALL ON FUNCTION artfolio_private.audit_artist_profile_report() FROM PUBLIC, anon, authenticated;
  CREATE TRIGGER audit_artist_profile_report AFTER UPDATE ON public.artist_profile_reports
    FOR EACH ROW EXECUTE FUNCTION artfolio_private.audit_artist_profile_report();
END $$;

ALTER TABLE public.artist_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_profile_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.artist_profiles, public.artist_profile_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.artist_profiles TO anon, authenticated;
GRANT INSERT (user_id, slug, display_name, bio, website_url, instagram_handle, is_public),
  UPDATE (slug, display_name, bio, website_url, instagram_handle, is_public)
  ON public.artist_profiles TO authenticated;
GRANT ALL ON public.artist_profiles TO service_role;
GRANT ALL ON public.artist_profile_reports TO service_role;

CREATE POLICY artist_profile_public_read ON public.artist_profiles FOR SELECT TO anon, authenticated
  USING (is_public AND (SELECT artfolio_private.is_active_artist(artist_profiles.user_id)));
CREATE POLICY artist_profile_owner_read ON public.artist_profiles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT artfolio_private.can_manage_artist_profile()));
CREATE POLICY artist_profile_owner_insert ON public.artist_profiles FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT artfolio_private.can_manage_artist_profile()));
CREATE POLICY artist_profile_owner_update ON public.artist_profiles FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT artfolio_private.can_manage_artist_profile()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT artfolio_private.can_manage_artist_profile()));

CREATE FUNCTION public.get_artist_published_artworks(p_artist_user_id uuid)
RETURNS TABLE (id text, title text, description text, image_url text, category text, medium text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $function$
  SELECT a.id, a.title, a.description, a.image_url, a.category, a.medium, a.created_at
  FROM public.artworks a
  WHERE a.owner_user_id = p_artist_user_id AND a.publication_status = 'published'
    AND EXISTS (SELECT 1 FROM public.artist_profiles p WHERE p.user_id = p_artist_user_id AND p.is_public)
    AND artfolio_private.is_active_artist(p_artist_user_id)
  ORDER BY a.created_at DESC LIMIT 48;
$function$;
REVOKE ALL ON FUNCTION public.get_artist_published_artworks(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_artist_published_artworks(uuid) TO anon, authenticated;

CREATE FUNCTION public.review_artist_profile_report(
  p_report_id uuid, p_decision text, p_reason text, p_actor uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE v_report public.artist_profile_reports%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS (
    SELECT 1 FROM public.platform_admin_grants WHERE user_id = p_actor AND role = 'super_admin' AND active
  ) THEN RAISE EXCEPTION 'Platform authority required' USING ERRCODE = '42501'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('dismissed','profile_hidden') OR p_reason IS NULL
    OR char_length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Invalid moderation decision' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_report FROM public.artist_profile_reports WHERE id = p_report_id FOR UPDATE;
  IF NOT FOUND OR v_report.status <> 'open' THEN
    RAISE EXCEPTION 'Report is not open' USING ERRCODE = '23505';
  END IF;
  IF p_decision = 'profile_hidden' THEN
    UPDATE public.artist_profiles SET is_public = false, updated_at = now()
      WHERE user_id = v_report.artist_user_id;
  END IF;
  UPDATE public.artist_profile_reports SET status = p_decision, reviewed_at = now(),
    reviewed_by = p_actor, review_reason = btrim(p_reason) WHERE id = p_report_id;
  RETURN p_report_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.review_artist_profile_report(uuid,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_artist_profile_report(uuid,text,text,uuid) TO service_role;
