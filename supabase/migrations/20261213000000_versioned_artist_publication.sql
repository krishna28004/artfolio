-- Local forward migration. Apply after the media, profile and moderation migrations.
BEGIN;

-- Lock the artwork first in both paths. A stale upload cannot replace a newer
-- image or attach after a concurrent publish. Advance the same revision used by
-- metadata edits so the artist must publish the image they actually previewed.
CREATE FUNCTION public.attach_artist_image(
  p_user_id uuid, p_artwork_id text, p_revision timestamptz, p_path text
) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_revision timestamptz;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR p_artwork_id NOT LIKE 'artist-%'
    OR NOT artfolio_private.can_manage_artist_media(p_user_id,p_artwork_id) THEN
    RAISE EXCEPTION 'Editable draft required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.artworks WHERE id=p_artwork_id AND owner_user_id=p_user_id
    AND publication_status='draft' AND updated_at=p_revision FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Draft changed' USING ERRCODE='P0002'; END IF;
  IF p_path IS NULL OR NOT starts_with(p_path, p_user_id::text || '/' || p_artwork_id || '/')
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='artist-artwork-private' AND name=p_path)
    THEN RAISE EXCEPTION 'Image unavailable' USING ERRCODE='22023'; END IF;
  INSERT INTO public.artist_artwork_media (artwork_id,owner_user_id,private_path)
    VALUES (p_artwork_id,p_user_id,p_path)
    ON CONFLICT (artwork_id) DO UPDATE SET private_path=excluded.private_path,updated_at=clock_timestamp()
      WHERE artist_artwork_media.owner_user_id=p_user_id AND artist_artwork_media.public_path IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Media changed' USING ERRCODE='P0002'; END IF;
  UPDATE public.artworks SET updated_at=clock_timestamp() WHERE id=p_artwork_id RETURNING updated_at INTO v_revision;
  INSERT INTO public.audit_logs(actor,action,target_type,target_id,metadata)
    VALUES ('artist:' || p_user_id::text,'artist_image_attached','artwork',p_artwork_id,'{}'::jsonb);
  RETURN v_revision;
END;
$$;
REVOKE ALL ON FUNCTION public.attach_artist_image(uuid,text,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.attach_artist_image(uuid,text,timestamptz,text) TO service_role;

CREATE FUNCTION public.publish_artist_draft(
  p_user_id uuid, p_artwork_id text, p_revision timestamptz,
  p_private_path text, p_public_path text, p_public_url text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_artist text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR p_artwork_id NOT LIKE 'artist-%'
    OR NOT artfolio_private.can_manage_artist_media(p_user_id,p_artwork_id) THEN
    RAISE EXCEPTION 'Editable draft required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.artworks WHERE id=p_artwork_id AND owner_user_id=p_user_id
    AND publication_status='draft' AND updated_at=p_revision FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Draft changed' USING ERRCODE='P0002'; END IF;
  SELECT display_name INTO v_artist FROM public.artist_profiles WHERE user_id=p_user_id
    AND is_public AND NOT moderation_hidden FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Public profile required' USING ERRCODE='42501'; END IF;
  IF p_public_path IS NULL OR NOT starts_with(p_public_path,'artists/' || p_user_id::text || '/' || p_artwork_id || '/')
    OR p_public_url IS NULL OR p_public_url !~ '^https://[^/]+/storage/v1/object/public/artist-artwork-public/'
    OR split_part(p_public_url,'/storage/v1/object/public/artist-artwork-public/',2) <> p_public_path THEN
    RAISE EXCEPTION 'Invalid publication path' USING ERRCODE='22023';
  END IF;
  UPDATE public.artist_artwork_media SET public_path=p_public_path, updated_at=clock_timestamp()
    WHERE artwork_id=p_artwork_id AND owner_user_id=p_user_id AND private_path=p_private_path AND public_path IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Media changed' USING ERRCODE='P0002'; END IF;
  -- The existing publication trigger also verifies the public storage object,
  -- artist access and the database publication switch before this update commits.
  UPDATE public.artworks SET artist=v_artist,image_url=p_public_url,publication_status='published',
    updated_at=clock_timestamp() WHERE id=p_artwork_id;
  INSERT INTO public.audit_logs(actor,action,target_type,target_id,metadata)
    VALUES ('artist:' || p_user_id::text,'artist_published','artwork',p_artwork_id,'{}'::jsonb);
  RETURN p_artwork_id;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_artist_draft(uuid,text,timestamptz,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.publish_artist_draft(uuid,text,timestamptz,text,text,text) TO service_role;
COMMIT;
