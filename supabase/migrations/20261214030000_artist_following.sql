CREATE TABLE public.artist_follows (
  member_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  artist_id uuid NOT NULL REFERENCES public.artist_profiles(user_id) ON DELETE CASCADE,
  followed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, artist_id),
  CHECK (member_id <> artist_id)
);
ALTER TABLE public.artist_follows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.artist_follows FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON public.artist_follows TO service_role;
CREATE INDEX artist_follows_target ON public.artist_follows(artist_id);
CREATE INDEX artist_follows_recent ON public.artist_follows(member_id, followed_at DESC, artist_id);

-- Never reorder a published piece on metadata edits. Historical records use creation time.
ALTER TABLE public.artworks ADD COLUMN feed_published_at timestamptz;
CREATE FUNCTION artfolio_private.stamp_publication() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.publication_status = 'published' AND
     (TG_OP = 'INSERT' OR OLD.publication_status IS DISTINCT FROM 'published') THEN
    NEW.feed_published_at := clock_timestamp();
  ELSIF NEW.publication_status IS DISTINCT FROM 'published' THEN
    NEW.feed_published_at := NULL;
  ELSE
    NEW.feed_published_at := OLD.feed_published_at;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER zz_stamp_publication BEFORE INSERT OR UPDATE ON public.artworks
FOR EACH ROW EXECUTE FUNCTION artfolio_private.stamp_publication();
CREATE INDEX followed_publications ON public.artworks(owner_user_id, (coalesce(feed_published_at, created_at)) DESC, id DESC)
  WHERE publication_status='published';

CREATE FUNCTION public.set_artist_follow(p_member uuid, p_artist uuid, p_follow boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_follow THEN
    PERFORM 1 FROM public.artist_profiles p JOIN public.artist_access x ON x.user_id=p.user_id
      WHERE p.user_id=p_artist AND p.user_id<>p_member AND x.status='active'
      AND p.is_public AND NOT p.moderation_hidden FOR SHARE OF p,x;
    IF NOT FOUND THEN RETURN false; END IF;
    INSERT INTO public.artist_follows(member_id,artist_id) VALUES (p_member,p_artist) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.artist_follows WHERE member_id=p_member AND artist_id=p_artist;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.set_artist_follow(uuid,uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_artist_follow(uuid,uuid,boolean) TO service_role;

CREATE FUNCTION public.following_feed(p_before timestamptz DEFAULT NULL, p_id text DEFAULT NULL)
RETURNS TABLE (id text, title text, image_url text, medium text, published_at timestamptz, slug text, display_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.id,a.title,a.image_url,a.medium,coalesce(a.feed_published_at,a.created_at),p.slug,p.display_name
  FROM public.artist_follows f
  JOIN public.artist_profiles p ON p.user_id=f.artist_id
  JOIN public.artist_access x ON x.user_id=f.artist_id
  JOIN public.artworks a ON a.owner_user_id=f.artist_id
  WHERE f.member_id=auth.uid() AND x.status='active' AND p.is_public AND NOT p.moderation_hidden
    AND a.publication_status='published' AND nullif(a.image_url,'') IS NOT NULL
    AND (p_before IS NULL OR (coalesce(a.feed_published_at,a.created_at),a.id)<(p_before,p_id))
  ORDER BY coalesce(a.feed_published_at,a.created_at) DESC,a.id DESC LIMIT 13
$$;
REVOKE ALL ON FUNCTION public.following_feed(timestamptz,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.following_feed(timestamptz,text) TO authenticated;

CREATE FUNCTION public.followed_artists()
RETURNS TABLE (artist_id uuid, slug text, display_name text, followed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT f.artist_id, CASE WHEN p.is_public AND NOT p.moderation_hidden AND x.status='active' THEN p.slug END,
    CASE WHEN p.is_public AND NOT p.moderation_hidden AND x.status='active' THEN p.display_name END,f.followed_at
  FROM public.artist_follows f JOIN public.artist_profiles p ON p.user_id=f.artist_id
  JOIN public.artist_access x ON x.user_id=f.artist_id WHERE f.member_id=auth.uid()
$$;
REVOKE ALL ON FUNCTION public.followed_artists() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.followed_artists() TO authenticated;
