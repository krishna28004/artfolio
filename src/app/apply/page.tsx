import type { Metadata } from "next";
import { artistApplicationsEnabled, membersEnabled } from "@/features/members/server/gates";
import { ApplyClient } from "@/features/members/components/ApplyClient";

export const metadata: Metadata = {
  title: "Artist applications | Artfolio",
  description: "Apply to share your work on Artfolio.",
};

export default function ApplyPage() {
  return <ApplyClient membersOpen={membersEnabled()} applicationsOpen={artistApplicationsEnabled()} />;
}
