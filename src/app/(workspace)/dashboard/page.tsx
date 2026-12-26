import { WorkspaceSession } from "@/modules/wedding/components/workspace-session";
import { workspacePage } from "@/modules/wedding/access";
import { partnerAccess } from "@/modules/wedding/partner-invitations/dashboard";
import { PlanningDashboard } from "@/modules/dashboard/planning-dashboard";
import "./dashboard.css";
import "./events.css";
import "./tasks.css";
import "./expenses.css";
import "./guests.css";
import "@/app/guest-invitation/invitation.css";
import { Invitations } from "@/modules/invitations/board";
import { mailEnabled } from "@/integrations/brevo";
import { GuestBoard } from "@/modules/guests/board";
import { guestPage, overview as guestOverview } from "@/modules/guests/queries";
import { ExpenseBoard } from "@/modules/expenses/board";
import { expensePage, overview } from "@/modules/expenses/queries";
import { balance } from "@/modules/expenses/money";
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
  const { view, section, add, ...query } = await searchParams;
  const sample = view === "sample";
  const partner =
    !sample && workspace?.role === "ADMIN"
      ? await partnerAccess(String(workspace.wedding._id))
      : null;
  const weddingId = workspace ? String(workspace.wedding._id) : "";
  const live = !!workspace && !sample;
  const [
    events,
    taskCounts,
    tasks,
    expenseTotals,
    expenses,
    guestCounts,
    guests,
  ] = await Promise.all([
    live && (!section || section === "events" || section === "tasks")
      ? schedule(weddingId)
      : [],
    live && !section
      ? taskSummary(weddingId)
      : { total: 0, completed: 0, overdue: 0 },
    live && section === "tasks" ? taskBoard(weddingId) : [],
    live && !section ? overview(weddingId) : balance(0, 0),
    live && section === "expenses" ? expensePage(weddingId, query) : null,
    live && !section
      ? guestOverview(weddingId)
      : { invitationUnits: 0, invitedMembers: 0, submittedUnits: 0 },
    live && (section === "guests" || section === "invitations")
      ? guestPage(weddingId, query)
      : null,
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
          expenseTotals={expenseTotals}
          guestCounts={guestCounts}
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
            ) : expenses ? (
              <ExpenseBoard
                key={weddingId}
                weddingId={weddingId}
                accountId={accountId}
                payer={name}
                add={add === "1"}
                {...expenses}
              />
            ) : guests && section === "invitations" ? (
              <Invitations
                key={weddingId}
                weddingId={weddingId}
                accountId={accountId}
                mail={mailEnabled()}
                {...guests}
              />
            ) : guests ? (
              <GuestBoard
                key={weddingId}
                weddingId={weddingId}
                accountId={accountId}
                add={add === "1"}
                {...guests}
              />
            ) : null
          }
          refresh={
            !sample &&
            (!section ||
              section === "events" ||
              section === "tasks" ||
              section === "guests" ||
              section === "invitations" ||
              section === "expenses") ? (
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
