import { WorkspaceSession } from "@/modules/wedding/components/workspace-session";
import { workspacePage } from "@/modules/wedding/access";
import { PartnerSection } from "@/modules/wedding/components/partner-section";
import { partnerAccess } from "@/modules/wedding/partner-invitations/dashboard";
import {
  Expired,
  WeddingSummary,
} from "@/modules/wedding/components/wedding-summary";
export const metadata = { title: "Our wedding | Make My Marriage" };
export default async function Dashboard() {
  const { accountId, name, workspace } = await workspacePage("dashboard");
  const partner =
    workspace?.role === "ADMIN"
      ? await partnerAccess(String(workspace.wedding._id))
      : null;
  return (
    <WorkspaceSession accountId={accountId}>
      {workspace ? (
        <WeddingSummary name={name} workspace={workspace}>
          {partner && (
            <PartnerSection
              accountId={accountId}
              weddingId={String(workspace.wedding._id)}
              {...partner}
            />
          )}
        </WeddingSummary>
      ) : (
        <Expired />
      )}
    </WorkspaceSession>
  );
}
