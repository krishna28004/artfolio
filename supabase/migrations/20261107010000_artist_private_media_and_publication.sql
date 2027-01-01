-- Private artist uploads and explicit self-publication. Local/test rehearsal only.
-- Both database switches start closed; no Production rollout is authorized.

INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
VALUES ('artist-artwork-private','artist-artwork-private',false,10485760,ARRAY['image/webp'])
ON CONFLICT(id) DO NOTHING;
INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
VALUES ('artist-artwork-public','artist-artwork-public',true,10485760,ARRAY['image/webp'])
ON CONFLICT(id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='artist-artwork-private' AND NOT public
    AND file_size_limit=10485760 AND allowed_mime_types=ARRAY['image/webp']::text[])
    OR NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='artist-artwork-public' AND public
      AND file_size_limit=10485760 AND allowed_mime_types=ARRAY['image/webp']::text[]) THEN
    RAISE EXCEPTION 'Existing artist artwork bucket configuration is incompatible; inspect it before applying this migration';
  END IF;
END $$;

CREATE TABLE public.artist_artwork_media (
  artwork_id text PRIMARY KEY REFERENCES public.artworks(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  private_path text NOT NULL UNIQUE,
  public_path text UNIQUE,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (private_path LIKE owner_user_id::text || '/' || artwork_id || '/%'),
  CHECK (public_path IS NULL OR public_path LIKE 'artists/' || owner_user_id::text || '/' || artwork_id || '/%')
);
ALTER TABLE public.artist_artwork_media ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.artist_artwork_media FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.artist_artwork_media TO service_role;

DO $$
BEGIN
  CREATE TABLE artfolio_private.artist_media_settings (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), enabled boolean NOT NULL DEFAULT false
  );
  REVOKE ALL ON artfolio_private.artist_media_settings FROM PUBLIC, anon, authenticated, service_role;
  INSERT INTO artfolio_private.artist_media_settings DEFAULT VALUES;

  CREATE TABLE artfolio_private.artist_publication_settings (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), enabled boolean NOT NULL DEFAULT false
  );
  REVOKE ALL ON artfolio_private.artist_publication_settings FROM PUBLIC, anon, authenticated, service_role;
  INSERT INTO artfolio_private.artist_publication_settings DEFAULT VALUES;

  CREATE FUNCTION artfolio_private.can_manage_artist_media(p_user_id uuid, p_artwork_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $function$
    SELECT EXISTS (SELECT 1 FROM artfolio_private.artist_media_settings WHERE singleton AND enabled)
      AND EXISTS (SELECT 1 FROM public.artist_access a WHERE a.user_id=p_user_id AND a.status='active')
      AND EXISTS (SELECT 1 FROM public.artworks w WHERE w.id=p_artwork_id
        AND w.owner_user_id=p_user_id AND w.publication_status='draft');
  $function$;
  REVOKE ALL ON FUNCTION artfolio_private.can_manage_artist_media(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION artfolio_private.can_manage_artist_media(uuid,text) TO service_role;

  -- PostgREST exposes public by default. Keep the helper private and expose
  -- only a service-role-guarded RPC for the server API.
  CREATE FUNCTION public.can_manage_artist_media(p_user_id uuid, p_artwork_id text) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $function$
  BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'Service role required' USING ERRCODE='42501';
    END IF;
    RETURN artfolio_private.can_manage_artist_media(p_user_id, p_artwork_id);
  END;
  $function$;
  REVOKE ALL ON FUNCTION public.can_manage_artist_media(uuid,text) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.can_manage_artist_media(uuid,text) TO service_role;

  CREATE FUNCTION artfolio_private.guard_artist_media_draft() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.artworks w WHERE w.id=NEW.artwork_id
      AND w.owner_user_id=NEW.owner_user_id AND w.publication_status='draft') THEN
      RAISE EXCEPTION 'Artist media can only attach to its own draft' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
  END;
  $function$;
  REVOKE ALL ON FUNCTION artfolio_private.guard_artist_media_draft() FROM PUBLIC, anon, authenticated, service_role;
  CREATE TRIGGER guard_artist_media_draft BEFORE INSERT OR UPDATE ON public.artist_artwork_media
    FOR EACH ROW EXECUTE FUNCTION artfolio_private.guard_artist_media_draft();

  CREATE FUNCTION artfolio_private.can_publish_artist_work(p_user_id uuid, p_artwork_id text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $function$
    SELECT EXISTS (SELECT 1 FROM artfolio_private.artist_publication_settings WHERE singleton AND enabled)
      AND EXISTS (SELECT 1 FROM public.artist_access a WHERE a.user_id=p_user_id AND a.status='active')
      AND EXISTS (SELECT 1 FROM public.artist_profiles p WHERE p.user_id=p_user_id AND p.is_public)
      AND EXISTS (SELECT 1 FROM public.artist_artwork_media m WHERE m.owner_user_id=p_user_id
        AND m.artwork_id=p_artwork_id AND m.public_path IS NOT NULL)
      AND EXISTS (SELECT 1 FROM storage.objects o JOIN public.artist_artwork_media m
        ON o.bucket_id='artist-artwork-public' AND o.name=m.public_path
        WHERE m.owner_user_id=p_user_id AND m.artwork_id=p_artwork_id);
  $function$;
  REVOKE ALL ON FUNCTION artfolio_private.can_publish_artist_work(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION artfolio_private.can_publish_artist_work(uuid,text) TO service_role;

  CREATE FUNCTION artfolio_private.guard_artist_publication() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
  BEGIN
    IF NEW.id LIKE 'artist-%' AND NEW.owner_user_id IS NOT NULL
      AND NEW.publication_status='published' AND OLD.publication_status IS DISTINCT FROM 'published' THEN
      IF NOT artfolio_private.can_publish_artist_work(NEW.owner_user_id, NEW.id)
        OR nullif(btrim(NEW.image_url),'') IS NULL
        OR NOT EXISTS (SELECT 1 FROM public.artist_artwork_media m
          WHERE m.owner_user_id=NEW.owner_user_id AND m.artwork_id=NEW.id
            AND NEW.image_url LIKE '%/storage/v1/object/public/artist-artwork-public/' || m.public_path) THEN
        RAISE EXCEPTION 'Artist publishing requirements are not met' USING ERRCODE='42501';
      END IF;
    END IF;
    RETURN NEW;
  END;
  $function$;
  REVOKE ALL ON FUNCTION artfolio_private.guard_artist_publication() FROM PUBLIC, anon, authenticated, service_role;
  CREATE TRIGGER guard_artist_publication BEFORE UPDATE OF publication_status ON public.artworks
    FOR EACH ROW EXECUTE FUNCTION artfolio_private.guard_artist_publication();
END $$;

-- Artist-created works only appear publicly when their profile is public and
-- their access remains active. Existing founder artwork IDs stay untouched.
-- The restrictive policy also applies to anon; this helper returns false for
-- anonymous callers because auth.uid() is NULL, and exposes no user data.
GRANT EXECUTE ON FUNCTION artfolio_private.can_edit_artist_drafts() TO anon;
CREATE POLICY artist_published_work_requires_active_public_profile ON public.artworks AS RESTRICTIVE
  FOR SELECT TO anon, authenticated USING (
    (publication_status='published' AND (id NOT LIKE 'artist-%' OR EXISTS (
      SELECT 1 FROM public.artist_profiles p
      WHERE p.user_id=artworks.owner_user_id AND p.is_public
        AND artfolio_private.is_active_artist(p.user_id)
    ))) OR (publication_status='draft' AND owner_user_id=(SELECT auth.uid())
      AND artfolio_private.can_edit_artist_drafts())
  );
