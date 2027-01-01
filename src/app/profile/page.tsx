import { isCommissionReleaseEnabled } from "@/shared/utils/release-controls";
import { artistApplicationsEnabled, followingEnabled, membersEnabled } from "@/features/members/server/gates";
import { MemberProfile } from "@/features/members/components/MemberProfile";

export const metadata = { title: "Member profile | Artfolio", robots: { index: false } };
async function googleAvailable() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !apikey) return false;
  try {
    const response = await fetch(url + "/auth/v1/settings", {
      headers: { apikey }, next: { revalidate: 300 }, signal: AbortSignal.timeout(1800)
    });
    return response.ok && (await response.json()).external?.google === true;
  } catch { return false; }
}

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <MemberProfile applications={artistApplicationsEnabled()} orders={isCommissionReleaseEnabled()} googleEnabled={membersEnabled() && await googleAvailable()} following={followingEnabled()} enabled={membersEnabled()} commission={next === "commission"} />;
}
