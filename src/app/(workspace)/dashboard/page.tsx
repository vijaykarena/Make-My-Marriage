import { WorkspaceSession } from "@/modules/wedding/components/workspace-session";
import { workspacePage } from "@/modules/wedding/access";
import { partnerAccess } from "@/modules/wedding/partner-invitations/dashboard";
import { PlanningDashboard } from "@/modules/dashboard/planning-dashboard";
import "./dashboard.css";
import {
  Expired,
  WeddingSummary,
} from "@/modules/wedding/components/wedding-summary";
export const metadata = { title: "Our wedding | Make My Marriage" };
export default async function Dashboard({
  searchParams,
}: PageProps<"/dashboard">) {
  const { accountId, name, workspace } = await workspacePage("dashboard");
  const { view, section } = await searchParams;
  const sample = view === "sample";
  const partner =
    !sample && workspace?.role === "ADMIN"
      ? await partnerAccess(String(workspace.wedding._id))
      : null;
  return (
    <WorkspaceSession accountId={accountId}>
      {workspace ? (
        <PlanningDashboard
          sample={sample}
          section={typeof section === "string" ? section : ""}
          summary={<WeddingSummary name={name} workspace={workspace} />}
          accountId={accountId}
          weddingId={String(workspace.wedding._id)}
          partner={partner}
        />
      ) : (
        <Expired />
      )}
    </WorkspaceSession>
  );
}
