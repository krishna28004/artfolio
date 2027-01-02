-- Private activity receipts. Source content stays in its authoritative table.
CREATE TABLE public.member_activity_reads (
  member_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  activity_key text NOT NULL CHECK (char_length(activity_key) BETWEEN 3 AND 300),
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(member_id, activity_key)
);
ALTER TABLE public.member_activity_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_activity_reads FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION artfolio_private.member_activity_items(p_member uuid)
RETURNS TABLE(activity_key text, kind text, target text, label text, occurred_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT 'work:' || a.id, 'work', a.id, a.title, coalesce(a.feed_published_at,a.created_at)
  FROM public.artist_follows f JOIN public.artist_profiles p ON p.user_id=f.artist_id
  JOIN public.artist_access x ON x.user_id=f.artist_id JOIN public.artworks a ON a.owner_user_id=f.artist_id
  WHERE f.member_id=p_member AND x.status='active' AND p.is_public AND NOT p.moderation_hidden
    AND a.publication_status='published' AND nullif(a.image_url,'') IS NOT NULL
    AND coalesce(a.feed_published_at,a.created_at)>=f.followed_at
  UNION ALL
  SELECT 'commission:' || e.id::text, 'commission', c.id::text, c.request_reference, e.created_at
  FROM public.commission_events e JOIN public.commissions c ON c.id=e.commission_id
  WHERE c.customer_user_id=p_member AND e.actor_type IN ('owner','gateway','system')
    AND e.event_type IN ('quote_sent','reply','progress','start','ready','deliver','cancel','reject',
      'payment_captured','refund_processed','refund_initiated','revision_requested','completed','fulfilled')
  UNION ALL
  SELECT 'message:' || m.id::text, 'message', coalesce(m.application_id::text,'support'), 'Studio reply', m.created_at
  FROM public.studio_messages m WHERE m.member_id=p_member AND m.sender='studio'
$$;
REVOKE ALL ON FUNCTION artfolio_private.member_activity_items(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.my_member_activity(p_before timestamptz DEFAULT NULL,p_key text DEFAULT NULL)
RETURNS TABLE(activity_key text,kind text,target text,label text,occurred_at timestamptz,read boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT a.*, r.read_at IS NOT NULL FROM artfolio_private.member_activity_items(auth.uid()) a
  LEFT JOIN public.member_activity_reads r ON r.member_id=auth.uid() AND r.activity_key=a.activity_key
  WHERE auth.uid() IS NOT NULL AND (p_before IS NULL OR (a.occurred_at,a.activity_key)<(p_before,p_key))
  ORDER BY a.occurred_at DESC,a.activity_key DESC LIMIT 51
$$;
REVOKE ALL ON FUNCTION public.my_member_activity(timestamptz,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_member_activity(timestamptz,text) TO authenticated;

CREATE FUNCTION public.read_member_activity(p_key text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR p_key IS NULL OR char_length(p_key)>300 OR NOT EXISTS (
    SELECT 1 FROM artfolio_private.member_activity_items(auth.uid()) a WHERE a.activity_key=p_key
  ) THEN RETURN false; END IF;
  INSERT INTO public.member_activity_reads(member_id,activity_key) VALUES(auth.uid(),p_key)
    ON CONFLICT DO NOTHING;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.read_member_activity(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_member_activity(text) TO authenticated;
