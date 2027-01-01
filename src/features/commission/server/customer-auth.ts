import "server-only";
import { cookies } from "next/headers";
import { COMMISSION_VERIFICATION_COOKIE, readCommissionVerification } from "@/features/commission/server/email-verification";
import { getVerifiedMember } from "@/features/members/server/member-auth";
import { membersEnabled } from "@/features/members/server/gates";

export type CommissionCustomer = { email: string; userId?: string };

let customerForTesting: CommissionCustomer | null | undefined;

/** Isolated route-test seam; application requests verify the member session or legacy signed proof. */
export function _setCommissionCustomerForTesting(customer: CommissionCustomer | null | undefined) {
  customerForTesting = customer;
}

export async function getVerifiedCommissionCustomer(): Promise<CommissionCustomer | null> {
  if (customerForTesting !== undefined) return customerForTesting;
  try {
    if (membersEnabled()) {
      const member = await getVerifiedMember();
      return member?.user.email ? { email: member.user.email.trim().toLowerCase(), userId: member.user.id } : null;
    }
    const marker = (await cookies()).get(COMMISSION_VERIFICATION_COOKIE)?.value;
    const email = readCommissionVerification(marker);
    return email ? { email } : null;
  } catch {
    return null;
  }
}
