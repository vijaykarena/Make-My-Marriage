import { AccountForm } from "@/modules/auth/account-form";
import { currentUser } from "@/modules/auth/session";
import { redirect } from "next/navigation";
import { invitationDestination } from "@/modules/wedding/partner-invitations/continuation";
import { parseInvitationReference } from "@/modules/wedding/partner-invitations/navigation";
export const metadata = { title: "Sign in | Make My Marriage" };
export default async function Page({ searchParams }: PageProps<"/sign-in">) {
  const reference = parseInvitationReference((await searchParams).invite);
  const actor = await currentUser();
  if (actor)
    redirect(await invitationDestination(actor.email ?? undefined, reference));
  return <AccountForm mode="sign-in" invitationReference={reference} />;
}
