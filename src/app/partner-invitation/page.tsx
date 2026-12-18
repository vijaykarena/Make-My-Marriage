import { Brand } from "@/app/header";
import { InvitationPreview } from "@/modules/wedding/components/invitation-preview";
import { parseInvitationReference } from "@/modules/wedding/partner-invitations/navigation";
import "./invitation.css";

export const metadata = {
  title: "Partner invitation | Make My Marriage",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default async function PartnerInvitation({
  searchParams,
}: PageProps<"/partner-invitation">) {
  const reference = parseInvitationReference((await searchParams).invite);
  return (
    <main className="partner-landing">
      <header>
        <Brand />
      </header>
      <InvitationPreview initialReference={reference} />
    </main>
  );
}
