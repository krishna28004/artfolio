import { discussionsEnabled } from "@/features/members/server/gates";
import { Discussion } from "@/features/members/components/Discussion";

export default function ReviewComments() {
  if (!discussionsEnabled()) return <p className="text-muted">Artwork discussions are currently disabled.</p>;
  return <Discussion />;
}
