import { WorkspaceSession } from "@/modules/wedding/components/workspace-session";
import { workspacePage } from "@/modules/wedding/access";
import { partnerAccess } from "@/modules/wedding/partner-invitations/dashboard";
import { PlanningDashboard } from "@/modules/dashboard/planning-dashboard";
import "./dashboard.css";
import "./events.css";
import { schedule } from "@/modules/events/service";
import { EventSchedule, EventRefresh } from "@/modules/events/schedule";
import {
  Expired,
  WeddingSummary,
} from "@/modules/wedding/components/wedding-summary";
export const metadata = { title: "Our wedding | Make My Marriage" };
export default async function Dashboard({
  searchParams,
}: PageProps<"/dashboard">) {
  const { accountId, name, workspace } = await workspacePage("dashboard");
  const { view, section, add } = await searchParams;
  const sample = view === "sample";
  const partner =
    !sample && workspace?.role === "ADMIN"
      ? await partnerAccess(String(workspace.wedding._id))
      : null;
  const events =
    workspace && !sample && (!section || section === "events")
      ? await schedule(String(workspace.wedding._id))
      : [];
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
          events={events}
          liveSchedule={
            !sample && section === "events" ? (
              <EventSchedule
                key={String(workspace.wedding._id)}
                events={events}
                weddingId={String(workspace.wedding._id)}
                accountId={accountId}
                primaryDate={workspace.wedding.primaryDate}
                version={workspace.wedding.lifecycleVersion ?? 0}
                add={add === "1"}
              />
            ) : null
          }
          refresh={
            !sample && (!section || section === "events") ? (
              <EventRefresh />
            ) : null
          }
        />
      ) : (
        <Expired />
      )}
    </WorkspaceSession>
  );
}
