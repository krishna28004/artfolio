-- M2 local forward migration. Do not apply to Production until the recovery gate is cleared.
-- The legacy public.users table is unrelated and deliberately untouched.

CREATE TABLE public.member_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.artist_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 80),
  portfolio_url text NOT NULL CHECK (char_length(portfolio_url) BETWEEN 12 AND 500 AND portfolio_url ~* '^https://[^[:space:]]+$'),
  statement text NOT NULL CHECK (char_length(btrim(statement)) BETWEEN 80 AND 2000),
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','rejected','withdrawn')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id),
  decision_reason text,
  CHECK (
    (status IN ('submitted','withdrawn') AND reviewed_at IS NULL AND reviewed_by IS NULL AND decision_reason IS NULL)
    OR
    (status IN ('approved','rejected') AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL
     AND decision_reason IS NOT NULL
     AND char_length(btrim(decision_reason)) BETWEEN 3 AND 1000)
  )
);
CREATE UNIQUE INDEX artist_applications_one_submitted_per_user
  ON public.artist_applications(user_id) WHERE status = 'submitted';
CREATE INDEX artist_applications_review_queue
  ON public.artist_applications(submitted_at, id) WHERE status = 'submitted';
CREATE INDEX artist_applications_user_history
  ON public.artist_applications(user_id, submitted_at DESC);

CREATE TABLE public.artist_access (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('active','suspended','revoked')),
  granted_by uuid NOT NULL REFERENCES auth.users(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  status_reason text NOT NULL CHECK (char_length(btrim(status_reason)) BETWEEN 3 AND 1000)
);

CREATE TABLE public.platform_admin_grants (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id),
  role text NOT NULL CHECK (role = 'super_admin'),
  active boolean NOT NULL DEFAULT true,
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES auth.users(id)
);

CREATE TABLE public.artist_access_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  application_id uuid REFERENCES public.artist_applications(id),
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  action text NOT NULL CHECK (action IN ('approved','rejected','suspended','reactivated','revoked')),
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX artist_access_events_user_time ON public.artist_access_events(user_id, created_at DESC);

ALTER TABLE public.member_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admin_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artist_access_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.member_profiles, public.artist_applications, public.artist_access,
  public.platform_admin_grants, public.artist_access_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.member_profiles, public.artist_applications, public.artist_access,
  public.platform_admin_grants, public.artist_access_events TO service_role;
GRANT SELECT ON public.member_profiles, public.artist_applications, public.artist_access TO authenticated;
GRANT UPDATE (display_name) ON public.member_profiles TO authenticated;

CREATE POLICY member_profiles_read_self ON public.member_profiles
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY member_profiles_update_self ON public.member_profiles
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY artist_applications_read_self ON public.artist_applications
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY artist_access_read_self ON public.artist_access
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.withdraw_artist_application(p_application_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid := auth.uid();
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR v_user IS NULL THEN
    RAISE EXCEPTION 'Authenticated member required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.artist_applications
  SET status = 'withdrawn'
  WHERE id = p_application_id AND user_id = v_user AND status = 'submitted';
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.withdraw_artist_application(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.withdraw_artist_application(uuid) TO authenticated;

CREATE FUNCTION public.review_artist_application(
  p_application_id uuid, p_decision text, p_reason text, p_actor uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_application public.artist_applications%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS (
    SELECT 1 FROM public.platform_admin_grants
    WHERE user_id = p_actor AND role = 'super_admin' AND active
  ) THEN
    RAISE EXCEPTION 'Platform authority required' USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approved','rejected') OR p_reason IS NULL OR
     char_length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Invalid decision' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_application FROM public.artist_applications
    WHERE id = p_application_id FOR UPDATE;
  IF NOT FOUND OR v_application.status <> 'submitted' THEN
    RAISE EXCEPTION 'Application is not pending' USING ERRCODE = '23505';
  END IF;
  IF p_decision = 'approved' AND EXISTS (
    SELECT 1 FROM public.artist_access WHERE user_id = v_application.user_id
  ) THEN
    RAISE EXCEPTION 'Artist access already exists; use a reviewed access transition' USING ERRCODE = '23505';
  END IF;
  UPDATE public.artist_applications SET status = p_decision,
    reviewed_at = now(), reviewed_by = p_actor, decision_reason = btrim(p_reason)
    WHERE id = p_application_id;
  IF p_decision = 'approved' THEN
    INSERT INTO public.artist_access (user_id,status,granted_by,updated_by,status_reason)
    VALUES (v_application.user_id,'active',p_actor,p_actor,btrim(p_reason));
  END IF;
  INSERT INTO public.artist_access_events (user_id,application_id,actor_id,action,reason)
    VALUES (v_application.user_id,p_application_id,p_actor,p_decision,btrim(p_reason));
  RETURN p_application_id;
END;
$$;
REVOKE ALL ON FUNCTION public.review_artist_application(uuid,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_artist_application(uuid,text,text,uuid) TO service_role;

CREATE FUNCTION public.set_artist_access_state(
  p_user_id uuid, p_state text, p_reason text, p_actor uuid
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_previous text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS (
    SELECT 1 FROM public.platform_admin_grants
    WHERE user_id = p_actor AND role = 'super_admin' AND active
  ) THEN
    RAISE EXCEPTION 'Platform authority required' USING ERRCODE = '42501';
  END IF;
  IF p_state IS NULL OR p_state NOT IN ('active','suspended','revoked') OR p_reason IS NULL OR
     char_length(btrim(p_reason)) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Invalid access transition' USING ERRCODE = '22023';
  END IF;
  SELECT status INTO v_previous FROM public.artist_access
    WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_previous = p_state OR v_previous = 'revoked' THEN
    RAISE EXCEPTION 'Access transition is not allowed' USING ERRCODE = '23505';
  END IF;
  UPDATE public.artist_access SET status = p_state, status_reason = btrim(p_reason),
    updated_at = now(), updated_by = p_actor WHERE user_id = p_user_id;
  INSERT INTO public.artist_access_events (user_id,actor_id,action,reason)
    VALUES (p_user_id,p_actor,
      CASE p_state WHEN 'active' THEN 'reactivated' WHEN 'suspended' THEN 'suspended' ELSE 'revoked' END,
      btrim(p_reason));
  RETURN p_state;
END;
$$;
REVOKE ALL ON FUNCTION public.set_artist_access_state(uuid,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_artist_access_state(uuid,text,text,uuid) TO service_role;
