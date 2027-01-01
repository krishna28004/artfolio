"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus } from "lucide-react";

export function FollowButton({ artist, name, initial }: { artist: string; name: string; initial: boolean }) {
  const router = useRouter();
  const [following, setFollowing] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/member/follow", { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ artist, follow: !following }) });
      if (res.status === 401) { router.push("/profile?next=feed"); return; }
      if (!res.ok) {
        setError(res.status === 429 ? "Please wait before trying again." : "Could not update. Refresh and retry.");
        return;
      }
      setFollowing(!following);
      router.refresh();
    } catch { setError("Connection interrupted. Refresh to check."); }
    finally { setBusy(false); }
  }
  return <div>
    <button type="button" aria-pressed={following} aria-label={(following ? "Unfollow " : "Follow ") + name}
      disabled={busy} onClick={change} className="group inline-flex min-h-11 items-center justify-center gap-2 border border-[#cbb68f] bg-[#e8d9bc] px-5 text-sm text-black transition-colors hover:bg-white aria-pressed:bg-transparent aria-pressed:text-[#e8d9bc] disabled:opacity-60">
      {following ? <Check size={16}/> : <Plus size={16}/>}
      {busy ? "Saving…" : following ? "Following" : "Follow"}
    </button>
    {error && <p role="alert" className="mt-2 text-sm text-red-200">{error}</p>}
  </div>;
}
