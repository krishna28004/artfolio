import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { followingEnabled } from "@/features/members/server/gates";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { ActivityList } from "@/features/members/components/ActivityList";

export const metadata = { title: "Activity | Artfolio", robots: { index: false } };
export default async function ActivityPage() {
  if (!followingEnabled()) notFound();
  if (!await getVerifiedMember()) redirect("/profile");
  return <div className="mx-auto w-full max-w-3xl px-5 pb-28 pt-12 text-text md:px-10 md:pt-20">
    <Link href="/profile" className="text-sm text-muted hover:text-primary">← My profile</Link>
    <header className="mt-8 border-b border-white/15 pb-7">
      <p className="text-xs uppercase tracking-[0.2em] text-primary">Member desk</p>
      <h1 className="mt-3 font-serif text-5xl md:text-7xl">Activity</h1>
      <p className="mt-4 text-muted">New artwork, commission updates and private studio replies.</p>
    </header>
    <ActivityList />
  </div>;
}
