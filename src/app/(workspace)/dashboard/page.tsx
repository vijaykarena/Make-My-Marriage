import { WorkspaceSession } from "@/modules/wedding/components/workspace-session";
import { workspacePage } from "@/modules/wedding/access";
import { partnerAccess } from "@/modules/wedding/partner-invitations/dashboard";
import { PlanningDashboard } from "@/modules/dashboard/planning-dashboard";
import "./dashboard.css";
import "./events.css";
import "./tasks.css";
import { TaskBoard } from "@/modules/tasks/board";
import { taskBoard, taskSummary } from "@/modules/tasks/service";
import { schedule } from "@/modules/events/service";
import { EventSchedule } from "@/modules/events/schedule";
import { DashboardRefresh } from "@/modules/dashboard/refresh";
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
  const weddingId = workspace ? String(workspace.wedding._id) : "";
  const live = !!workspace && !sample;
  const [events, taskCounts, tasks] = await Promise.all([
    live && (!section || section === "events" || section === "tasks")
      ? schedule(weddingId)
      : [],
    live && !section
      ? taskSummary(weddingId)
      : { total: 0, completed: 0, overdue: 0 },
    live && section === "tasks" ? taskBoard(weddingId) : [],
  ]);
  return (
    <WorkspaceSession accountId={accountId}>
      {workspace ? (
        <PlanningDashboard
          sample={sample}
          section={typeof section === "string" ? section : ""}
          summary={<WeddingSummary name={name} workspace={workspace} />}
          accountId={accountId}
          weddingId={weddingId}
          partner={partner}
          events={events}
          taskCounts={taskCounts}
          liveSection={
            !sample && section === "events" ? (
              <EventSchedule
                key={weddingId}
                events={events}
                weddingId={weddingId}
                accountId={accountId}
                primaryDate={workspace.wedding.primaryDate}
                version={workspace.wedding.lifecycleVersion ?? 0}
                add={add === "1"}
              />
            ) : !sample && section === "tasks" ? (
              <TaskBoard
                key={weddingId}
                weddingId={weddingId}
                accountId={accountId}
                admin={workspace.role === "ADMIN"}
                tasks={tasks}
                events={events.map(({ id, name, localDate, cancelledAt }) => ({
                  id,
                  name,
                  localDate,
                  cancelledAt,
                }))}
                add={add === "1"}
              />
            ) : null
          }
          refresh={
            !sample &&
            (!section || section === "events" || section === "tasks") ? (
              <DashboardRefresh />
            ) : null
          }
        />
      ) : (
        <Expired />
      )}
    </WorkspaceSession>
  );
}
