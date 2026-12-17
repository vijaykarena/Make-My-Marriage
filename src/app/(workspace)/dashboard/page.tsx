import { WorkspaceSession } from "@/modules/wedding/components/workspace-session";
import { workspacePage } from "@/modules/wedding/access";
import {
  Expired,
  WeddingSummary,
} from "@/modules/wedding/components/wedding-summary";
export const metadata = { title: "Our wedding | Make My Marriage" };
export default async function Dashboard() {
  const { accountId, name, workspace } = await workspacePage("dashboard");
  return (
    <WorkspaceSession accountId={accountId}>
      {workspace ? (
        <WeddingSummary name={name} workspace={workspace} />
      ) : (
        <Expired />
      )}
    </WorkspaceSession>
  );
}
