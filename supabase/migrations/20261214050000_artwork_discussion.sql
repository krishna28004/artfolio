CREATE TABLE public.artwork_comments (
  id uuid PRIMARY KEY,
  artwork_id text NOT NULL REFERENCES public.artworks(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 2 AND 800),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','reported')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id)
);
CREATE INDEX artwork_comments_queue ON public.artwork_comments(status,created_at);
CREATE INDEX artwork_comments_work ON public.artwork_comments(artwork_id,created_at DESC);
ALTER TABLE public.artwork_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.artwork_comments FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,DELETE ON public.artwork_comments TO service_role;
GRANT UPDATE(status,reviewed_by,reviewed_at) ON public.artwork_comments TO service_role;

-- The public response only contains the reviewed text, never private profile fields.
CREATE FUNCTION public.read_artwork_comments(p_artwork text)
RETURNS TABLE(id uuid,body text,created_at timestamptz,mine boolean,status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT c.id,c.body,c.created_at,coalesce(c.author_id=auth.uid(),false),c.status
 FROM public.artwork_comments c JOIN public.artworks a ON a.id=c.artwork_id
 WHERE a.id=p_artwork AND a.publication_status='published'
 AND (a.id NOT LIKE 'artist-%' OR EXISTS (
   SELECT 1 FROM public.artist_profiles p JOIN public.artist_access x ON x.user_id=p.user_id
   WHERE p.user_id=a.owner_user_id AND p.is_public AND NOT p.moderation_hidden AND x.status='active'))
 AND (c.status='approved' OR (c.author_id=auth.uid() AND c.status='pending'))
 ORDER BY c.created_at DESC,c.id DESC
$$;
REVOKE ALL ON FUNCTION public.read_artwork_comments(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_artwork_comments(text) TO anon, authenticated;
