import { AccountForm } from "@/modules/auth/account-form";
import { parseInvitationReference } from "@/modules/wedding/partner-invitations/navigation";
export const metadata = { title: "Verify email | Make My Marriage" };
export default async function Page({
  searchParams,
}: PageProps<"/verify-email">) {
  const reference = parseInvitationReference((await searchParams).invite);
  return <AccountForm mode="verify-email" invitationReference={reference} />;
}
