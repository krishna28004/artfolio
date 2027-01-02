-- Apply after the member admission migration in a reviewed environment.
ALTER TABLE public.member_profiles ADD COLUMN sticker text NOT NULL DEFAULT 'palette'
  CHECK (sticker IN ('palette','pencil','sun','flower','frame'));
GRANT UPDATE (sticker) ON public.member_profiles TO authenticated;

ALTER TABLE public.commissions ADD COLUMN customer_user_id uuid REFERENCES auth.users(id);
CREATE INDEX commissions_customer_user_id_idx ON public.commissions(customer_user_id, created_at DESC)
  WHERE customer_user_id IS NOT NULL;
