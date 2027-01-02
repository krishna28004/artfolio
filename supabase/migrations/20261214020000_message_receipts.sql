-- Two participants per thread. Only the recipient can acknowledge a message via the API.
ALTER TABLE public.studio_messages ADD COLUMN seen_at timestamptz;
GRANT UPDATE (seen_at) ON public.studio_messages TO service_role;
CREATE INDEX studio_message_history ON public.studio_messages(member_id, application_id, created_at DESC, id DESC);
CREATE INDEX studio_message_unread ON public.studio_messages(member_id, application_id, sender) WHERE seen_at IS NULL;

CREATE OR REPLACE VIEW public.support_inbox AS
SELECT DISTINCT ON (m.member_id) m.member_id, m.created_at, m.sender,
  count(*) FILTER (WHERE m.sender='member' AND m.seen_at IS NULL) OVER (PARTITION BY m.member_id) AS unread,
  p.display_name
FROM public.studio_messages m LEFT JOIN public.member_profiles p ON p.user_id=m.member_id
WHERE m.application_id IS NULL ORDER BY m.member_id, m.created_at DESC, m.id DESC;
REVOKE ALL ON public.support_inbox FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.support_inbox TO service_role;
