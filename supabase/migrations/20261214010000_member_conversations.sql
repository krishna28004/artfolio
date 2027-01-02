-- Verified identities get a private profile independently of artist admission.
CREATE FUNCTION public.prepare_member_profile() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL THEN
    INSERT INTO public.member_profiles(user_id, display_name) VALUES (NEW.id, 'Artfolio member')
      ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.prepare_member_profile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER prepare_member_profile AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.prepare_member_profile();
INSERT INTO public.member_profiles(user_id, display_name)
SELECT id, 'Artfolio member' FROM auth.users WHERE email_confirmed_at IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

CREATE TABLE public.studio_messages (
  id uuid PRIMARY KEY,
  member_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  application_id uuid REFERENCES public.artist_applications(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('member','studio')),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 1500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX studio_messages_thread ON public.studio_messages(member_id,application_id,created_at DESC);
ALTER TABLE public.studio_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_messages FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.studio_messages TO service_role;

CREATE FUNCTION public.check_application_thread() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.application_id IS NOT NULL THEN
    PERFORM 1 FROM public.artist_applications WHERE id = NEW.application_id
      AND user_id = NEW.member_id AND status = 'submitted' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Review closed' USING ERRCODE = '23514'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_application_thread BEFORE INSERT ON public.studio_messages
FOR EACH ROW EXECUTE FUNCTION public.check_application_thread();

CREATE VIEW public.support_inbox AS
SELECT DISTINCT ON (member_id) member_id, created_at, sender
FROM public.studio_messages WHERE application_id IS NULL
ORDER BY member_id, created_at DESC, id DESC;
REVOKE ALL ON public.support_inbox FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.support_inbox TO service_role;
