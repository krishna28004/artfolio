import { createBrowserClient } from '@supabase/ssr'

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    // The member callback owns the single-use PKCE exchange.
    { auth: { detectSessionInUrl: typeof window !== 'undefined' && window.location.pathname !== '/auth/member/callback' } }
  )
}
