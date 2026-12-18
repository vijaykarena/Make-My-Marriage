import { AccountForm } from "@/modules/auth/account-form";
import { parseInvitationReference } from "@/modules/wedding/partner-invitations/navigation";
export const metadata = { title: "Resend verification | Make My Marriage" };
export default async function Page({
  searchParams,
}: PageProps<"/resend-verification">) {
  const reference = parseInvitationReference((await searchParams).invite);
  return (
    <AccountForm mode="resend-verification" invitationReference={reference} />
  );
}
