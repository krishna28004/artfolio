-- M3 draft metadata only. A database switch stays closed until Studio is ready.
DO $$
BEGIN
  CREATE TABLE artfolio_private.artist_draft_settings (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    enabled boolean NOT NULL DEFAULT false
  );
  REVOKE ALL ON artfolio_private.artist_draft_settings FROM PUBLIC, anon, authenticated, service_role;
  INSERT INTO artfolio_private.artist_draft_settings DEFAULT VALUES;

  CREATE FUNCTION artfolio_private.can_edit_artist_drafts() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $function$
    SELECT EXISTS (SELECT 1 FROM artfolio_private.artist_draft_settings WHERE singleton AND enabled)
      AND EXISTS (SELECT 1 FROM public.artist_access WHERE user_id = auth.uid() AND status = 'active');
  $function$;
  REVOKE ALL ON FUNCTION artfolio_private.can_edit_artist_drafts() FROM PUBLIC, anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION artfolio_private.can_edit_artist_drafts() TO authenticated;

  -- Keep the restrictive public rule for anonymous visitors. Signed-in users
  -- get the same catalog plus their own drafts when their Studio access is active.
  ALTER POLICY "Artfolio published rows only" ON public.artworks TO anon;
  CREATE POLICY artwork_authenticated_visibility ON public.artworks AS RESTRICTIVE
    FOR SELECT TO authenticated USING (
      publication_status = 'published' OR (
        publication_status = 'draft' AND owner_user_id = (SELECT auth.uid())
        AND (SELECT artfolio_private.can_edit_artist_drafts())
      )
    );
  CREATE POLICY artwork_artist_drafts_read ON public.artworks FOR SELECT TO authenticated
    USING (publication_status = 'draft' AND owner_user_id = (SELECT auth.uid())
      AND (SELECT artfolio_private.can_edit_artist_drafts()));
  CREATE POLICY artwork_artist_drafts_create ON public.artworks FOR INSERT TO authenticated
    WITH CHECK (publication_status = 'draft' AND owner_user_id = (SELECT auth.uid())
      AND (SELECT artfolio_private.can_edit_artist_drafts()));
  CREATE POLICY artwork_artist_drafts_edit ON public.artworks FOR UPDATE TO authenticated
    USING (publication_status = 'draft' AND owner_user_id = (SELECT auth.uid())
      AND (SELECT artfolio_private.can_edit_artist_drafts()))
    WITH CHECK (publication_status = 'draft' AND owner_user_id = (SELECT auth.uid())
      AND (SELECT artfolio_private.can_edit_artist_drafts()));

  CREATE FUNCTION artfolio_private.prepare_artist_draft() RETURNS trigger
  LANGUAGE plpgsql SET search_path = '' AS $function$
  BEGIN
    IF current_user <> 'authenticated' THEN
      IF NEW.publication_status = 'published' AND NEW.owner_user_id IS NOT NULL
        AND nullif(btrim(NEW.image_url), '') IS NULL THEN
        RAISE EXCEPTION 'Owned artwork needs an image before publication' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
      SELECT display_name INTO NEW.artist FROM public.member_profiles WHERE user_id = auth.uid();
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Artist profile is required' USING ERRCODE = '42501';
      END IF;
      NEW.id := 'artist-' || gen_random_uuid();
      NEW.owner_user_id := auth.uid();
      NEW.publication_status := 'draft';
      NEW.image_url := '';
      NEW.image_urls := '{}';
      NEW.thumbnail_url := NULL;
      NEW.texture_url := NULL;
      NEW.is_available := false;
      NEW.sale_status := 'not_for_sale';
      NEW.price := NULL;
      NEW.is_featured := false;
      NEW.display_order := 0;
      NEW.wall_identifier := NULL;
      NEW.draft_wall_identifier := NULL;
      NEW.position_3d := NULL;
      NEW.rotation_3d := NULL;
      NEW.created_at := now();
    ELSIF (to_jsonb(NEW) - ARRAY['title','description','medium','dimensions','category','updated_at'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['title','description','medium','dimensions','category','updated_at']) THEN
      RAISE EXCEPTION 'Artist can edit draft details only' USING ERRCODE = '42501';
    END IF;

    NEW.title := btrim(NEW.title);
    IF NEW.title IS NULL OR char_length(NEW.title) NOT BETWEEN 1 AND 160
      OR char_length(NEW.description) > 4000 OR char_length(NEW.medium) > 120
      OR char_length(NEW.dimensions) > 120 OR char_length(NEW.category) > 120 THEN
      RAISE EXCEPTION 'Invalid artist draft details' USING ERRCODE = '22023';
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
  END;
  $function$;
  REVOKE ALL ON FUNCTION artfolio_private.prepare_artist_draft() FROM PUBLIC, anon, authenticated, service_role;
  CREATE TRIGGER prepare_artist_draft BEFORE INSERT OR UPDATE ON public.artworks
    FOR EACH ROW EXECUTE FUNCTION artfolio_private.prepare_artist_draft();

  CREATE OR REPLACE FUNCTION public.audit_artwork_write() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
  DECLARE
    artwork_actor text := CASE WHEN auth.role() = 'authenticated' AND auth.uid() IS NOT NULL
      THEN 'artist:' || auth.uid()::text ELSE 'owner' END;
  BEGIN
    IF TG_OP = 'DELETE' THEN
      INSERT INTO public.audit_logs(actor, action, target_type, target_id, metadata)
      VALUES (artwork_actor, 'artwork_delete', 'artwork', OLD.id,
        jsonb_build_object('title', OLD.title, 'publication_status', OLD.publication_status));
      RETURN OLD;
    END IF;
    INSERT INTO public.audit_logs(actor, action, target_type, target_id, metadata)
    VALUES (artwork_actor, 'artwork_' || lower(TG_OP), 'artwork', NEW.id,
      jsonb_build_object('title', NEW.title, 'publication_status', NEW.publication_status,
        'sale_status', NEW.sale_status));
    RETURN NEW;
  END;
  $function$;
  REVOKE ALL ON FUNCTION public.audit_artwork_write() FROM PUBLIC, anon, authenticated;

  GRANT INSERT (title, description, medium, dimensions, category),
        UPDATE (title, description, medium, dimensions, category) ON public.artworks TO authenticated;

  CREATE FUNCTION public.create_artist_artwork_draft(
    p_title text, p_description text, p_medium text, p_dimensions text, p_category text
  ) RETURNS TABLE (id text, title text, description text, artist text, medium text,
    dimensions text, category text, publication_status text, updated_at timestamptz)
  LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $function$
    INSERT INTO public.artworks AS draft (title, description, medium, dimensions, category)
    VALUES (p_title, p_description, p_medium, p_dimensions, p_category)
    RETURNING draft.id, draft.title, draft.description, draft.artist, draft.medium,
      draft.dimensions, draft.category, draft.publication_status, draft.updated_at;
  $function$;
  REVOKE ALL ON FUNCTION public.create_artist_artwork_draft(text,text,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION public.create_artist_artwork_draft(text,text,text,text,text) TO authenticated;
END $$;
