"use client";

import { artistReturn } from "@/features/members/schema/destination";
import { useEffect, useRef } from "react";
import { createClient } from "@/utils/supabase/client";

export default function MemberConfirmationCallback() {
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    async function complete() {
      const query = new URLSearchParams(window.location.search);
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const supabase = createClient();
      const code = query.get("code");
      const tokenHash = query.get("token_hash");
      const accessToken = fragment.get("access_token");
      const refreshToken = fragment.get("refresh_token");

      let error = null;
      if (query.has("error") || fragment.has("error")) {
        error = new Error("Confirmation provider returned an error");
      } else if (code) {
        ({ error } = await supabase.auth.exchangeCodeForSession(code));
      } else if (tokenHash) {
        ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "signup" }));
      } else if (accessToken && refreshToken) {
        ({ error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken }));
      } else {
        const { data, error: userError } = await supabase.auth.getUser();
        error = userError || (data.user?.email_confirmed_at ? null : new Error("Confirmation session missing"));
      }

      const slug = artistReturn(query);
      const destination = slug ? "/artists/" + slug : query.get("next") === "commission" ? "/commission?ref=" + encodeURIComponent((query.get("ref") || "").slice(0, 120)) : query.get("next") === "feed" ? "/feed" : query.get("next") === "collection" ? "/collection" : "/profile";
      window.location.replace(error ? "/profile?error=confirmation" : destination);
    }

    void complete().catch(() => window.location.replace("/profile?error=confirmation"));
  }, []);

  return <div className="mx-auto max-w-xl px-5 py-24 text-white" role="status">
    Completing your email confirmation…
  </div>;
}
