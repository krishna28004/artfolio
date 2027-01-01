"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { LogIn, LogOut, UserRound } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import styles from "@/components/layout/Sidebar.module.css";

export function MemberMenuAccount({ onClose }: { onClose: () => void }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const auth = createClient().auth;
    let live = true;
    void auth.getUser().then(({data}) => { if (live) setSignedIn(!!data.user?.email_confirmed_at); })
      .catch(() => { if (live) setSignedIn(false); });
    const { data: { subscription } } = auth.onAuthStateChange((_event, session) => {
      if (live) setSignedIn(!!session?.user.email_confirmed_at);
    });
    return () => { live = false; subscription.unsubscribe(); };
  }, []);
  async function signOut() {
    setBusy(true); setError("");
    try {
      const {error} = await createClient().auth.signOut({scope:"local"});
      if (error) throw error;
      window.location.assign("/");
    } catch { setError("Sign out failed. Please retry."); setBusy(false); }
  }
  return <>
    <Link href="/profile" onClick={onClose} className={styles.menuLink}>
      {signedIn ? <UserRound size={25}/> : <LogIn size={25}/>}
      <span className={styles.menuDivider}/><span className={styles.menuLabel}>{signedIn ? "My profile" : "Sign in / Create account"}</span>
    </Link>
    {signedIn && <button type="button" disabled={busy} onClick={() => void signOut()} className={styles.menuLink}>
      <LogOut size={25}/><span className={styles.menuDivider}/><span className={styles.menuLabel}>{busy ? "Signing out…" : "Sign out"}</span>
    </button>}
    {error && <p role="alert">{error}</p>}
  </>;
}
