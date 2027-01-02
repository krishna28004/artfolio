CREATE TABLE public.member_marks (
  member_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  artwork_id text NOT NULL REFERENCES public.artworks(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('like','save')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(member_id,artwork_id,kind)
);
ALTER TABLE public.member_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_marks FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON public.member_marks TO service_role;
CREATE INDEX member_marks_count ON public.member_marks(artwork_id,kind);
CREATE INDEX member_marks_saved ON public.member_marks(member_id,created_at DESC,artwork_id) WHERE kind='save';

-- Service writes only. Never trust client ownership or client-provided totals.
CREATE FUNCTION public.set_member_marks(p_member uuid,p_ids text[],p_kind text,p_add boolean)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE affected integer;
BEGIN
  IF cardinality(p_ids) NOT BETWEEN 1 AND 100 OR p_kind NOT IN ('save','like') OR p_add IS NULL THEN
    RAISE EXCEPTION 'Invalid selection' USING ERRCODE='22023';
  END IF;
  IF p_add THEN
    INSERT INTO public.member_marks(member_id,artwork_id,kind)
    SELECT p_member,a.id,p_kind FROM public.artworks a
    WHERE a.id=ANY(p_ids) AND a.publication_status='published'
      AND (a.id NOT LIKE 'artist-%' OR EXISTS (
        SELECT 1 FROM public.artist_profiles p JOIN public.artist_access x ON x.user_id=p.user_id
        WHERE p.user_id=a.owner_user_id AND p.is_public AND NOT p.moderation_hidden AND x.status='active'))
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.member_marks WHERE member_id=p_member AND artwork_id=ANY(p_ids) AND kind=p_kind;
  END IF;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END $$;
REVOKE ALL ON FUNCTION public.set_member_marks(uuid,text[],text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_member_marks(uuid,text[],text,boolean) TO service_role;

CREATE FUNCTION public.my_collection()
RETURNS TABLE(id text,title text,image_url text,artist text,saved_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT a.id,a.title,a.image_url,a.artist,m.created_at FROM public.member_marks m
  JOIN public.artworks a ON a.id=m.artwork_id
  WHERE m.member_id=auth.uid() AND m.kind='save' AND a.publication_status='published'
    AND (a.id NOT LIKE 'artist-%' OR EXISTS (
      SELECT 1 FROM public.artist_profiles p JOIN public.artist_access x ON x.user_id=p.user_id
      WHERE p.user_id=a.owner_user_id AND p.is_public AND NOT p.moderation_hidden AND x.status='active'))
$$;
REVOKE ALL ON FUNCTION public.my_collection() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_collection() TO authenticated;

CREATE FUNCTION public.my_artwork_marks(p_id text)
RETURNS TABLE(liked boolean,saved boolean,likes bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.member_marks WHERE member_id=auth.uid() AND artwork_id=p_id AND kind='like'),
    EXISTS(SELECT 1 FROM public.member_marks WHERE member_id=auth.uid() AND artwork_id=p_id AND kind='save'),
    (SELECT count(*) FROM public.member_marks WHERE artwork_id=p_id AND kind='like')
  FROM public.artworks a WHERE a.id=p_id AND a.publication_status='published'
    AND (a.id NOT LIKE 'artist-%' OR EXISTS (
      SELECT 1 FROM public.artist_profiles p JOIN public.artist_access x ON x.user_id=p.user_id
      WHERE p.user_id=a.owner_user_id AND p.is_public AND NOT p.moderation_hidden AND x.status='active'))
$$;
REVOKE ALL ON FUNCTION public.my_artwork_marks(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_artwork_marks(text) TO authenticated;
