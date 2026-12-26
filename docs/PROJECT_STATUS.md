# Make My Marriage project status

Signed-in couples can create a private wedding and return to its overview. The homepage planner remains a sample.

## Milestones

### 2026-12-26 · Milestone 4.5 — Digital invitations and RSVP (complete)

- Wedding members can preview, copy, replace, revoke and restore a private link for each guest or household. Guest links work without an account and display only the selected ceremonies. The browser exchanges the link for a separate signed guest cookie scoped to the guest API.
- Guests review and confirm one response per invited ceremony with a headcount up to the household size. Members can set a deadline, record phone responses and correct responses with a reason. Responses stay locked across link changes.
- The dashboard shows group responses and attendance by ceremony. Email invitations and reminders support individual and bulk sends through Brevo. Provider acceptance is distinct from delivery. Live delivery and recovery after interrupted email sends remain pending.
- Local tests cover invitation privacy, deadline checks, one-time responses, correction retries and revocation. The browser test verifies the signed-out guest flow and updated headcounts on the dashboard.

### 2026-12-25 · Milestone 4.4 — Guest management (complete)

- Members can add, edit and remove individuals or families, including households without email. Each entry has a headcount, side, optional contact details, category and notes, and one or more invited ceremonies. Cancelling or deleting a ceremony preserves the guest and removes that selection.
- The dashboard counts invited people and invitation groups. Guests shows counts by side and ceremony, search, sorting, filters and bulk removal. A family invited to multiple ceremonies counts once in the wedding total.
- CSV import previews errors and potential duplicates before saving. Members can download a template, copy ceremony IDs and export the filtered list. Imports accept up to 1,000 rows and 1 MB, saved in batches of up to 50.
- Each guest has a private invitation record. Vendor management has moved to v2.

### 2026-12-25 · Milestone 4.3 — Expense tracker (complete)

- Members can record agreed INR costs, custom categories, due dates, notes and receipt references. They can link a ceremony and add or select a manual vendor. Deleting a ceremony keeps its expenses and payments.
- Members can record, correct or remove advances and installments. Amounts use integer paise. The server recalculates balances, rejects overpayments and prevents stale edits and duplicate payment retries.
- The dashboard shows total, paid and outstanding amounts. Expenses supports search, filters, sorting, category, ceremony and vendor summaries, and filtered CSV downloads. Each payment has one row with repeated expense totals. Unpaid expenses have one row with blank payment fields.
- Receipt file uploads depend on the private media service. Full vendor management is planned for v2.

### 2026-12-25 · Milestone 4.2 — Shared tasks and wedding checklist (complete)

- Wedding members can create, edit and delete tasks with priority, an optional ceremony, an India-time deadline and up to 50 subtasks. Deleting a ceremony keeps its tasks and clears their event links.
- The list and Kanban views support status, My tasks, overdue and ceremony filters. The dashboard shows completed, total and overdue counts. The board and overview refresh on focus and every 30 seconds while visible.
- One member can claim a task at a time. The claimant or an administrator can release, complete or reopen it. Reopening makes the task available again. Tests cover concurrent claims, stale edits and permission checks.
- Members can select from 15 Indian wedding checklist items. Repeated imports skip existing items. CSV export includes task details and subtasks, with a limit of 3,000 tasks or 4 MB.
- Manager invitations and removal remain pending. The task permissions support existing manager memberships.

### 2026-12-25 · Milestone 4.1 — Wedding events and calendar (complete)

- Wedding members can add, edit, reschedule, cancel and delete ceremonies. Events include venue details, a map link, dress code and notes. The timeline and monthly calendar use India time and show status filters. Cancelled ceremonies remain available under Cancelled.
- The dashboard shows the active event count, next ceremony and Add event. The overview and Events refresh on focus and every 30 seconds while visible. Revision checks protect open edits from concurrent changes.
- Each event creates an album. Deletion from the dashboard keeps it as a custom album. The final non-cancelled end time sets expiry seven days later. A missing end time uses the end of the local day. With no active events the primary date applies.
- Immediate expiry requires confirmation and marks the wedding for deletion. Background cleanup, photo uploads, guest RSVPs and public schedules are pending.
- A two-partner browser test verifies a rescheduled ceremony on the dashboard, timeline and calendar, followed by cancellation and deletion. Local integration tests cover concurrent creation, stale edits and expiry rollback.

### 2026-12-25 · Milestone 3.3 — Shared dashboard and feature previews (complete)

- The dashboard shows the couple’s details, countdown and partner access. Administrators can manage partner invitations from the overview or Family & team.
- The planning menu opens each feature’s overview. Planned features show Coming soon. **View sample wedding** switches to a read-only example with a ceremony schedule, task progress, guest responses, expenses and other planning details.
- Sample figures are separate from the couple’s wedding. Live planning records and their dashboard totals depend on the respective feature modules.

### 2026-12-18 · Milestone 3.2 — Partner invitations (complete)

- Vijay approved the desktop and mobile Stitch designs for Phase 3.2.1.
- Phase 3.2.2 adds the invitation model, input validation and internal services for creating, previewing, replacing and revoking invitations. Only one partner invitation can be pending. Invitations expire after seven days or at wedding expiry, whichever comes first.
- 2026-12-18 · Phase 3.2.3 adds the members and partner invitation management APIs, manual link generation and Brevo dispatch. Automated tests use local synthetic accounts and simulated Brevo results. Live delivery and recovery after an interrupted send remain unverified.
- 2026-12-18 · Phase 3.2.4 adds the dashboard invitation card, pending delivery status, resend, link replacement and revocation confirmations, and the joined administrator list. A manual link is available when email is disabled.
- Phase 3.2.5 adds the invitation landing page, private continuation through registration and sign-in, and guidance for expired links and mismatched accounts.
- 2026-12-18 · Phase 3.2.6 lets the invited partner explicitly accept and open the shared dashboard as an equal administrator. The transaction checks the current account and link, enforces the membership and administrator limits, and consumes the invitation.
- Phase 3.2.7 verifies the email and manual link flows using an isolated database. The email browser test follows a replacement link through registration, email verification and acceptance. The dashboard hides a saved copy of a link after it detects a newer version. Live Brevo delivery remains unverified, and automatic recovery of interrupted sends is pending.
- Invitation previews keep separate continuations for each link, and sign-in checks for invitations opened in other tabs. Email links are usable while delivery confirmation is pending. Overlapping sends resolve independently, and failed sends preserve the current shareable link. The welcome page explains how invited partners can join.
- Following an invitation through registration, verification and sign-in preserves the selected wedding when several invitations are open. Requesting an email resend restarts dashboard polling.

### 2026-12-17 · Milestone 3.1 — Wedding creation and workspace overview (complete)

- A verified user can choose Bride or Groom, edit the prefilled name, customize the suggested title, preview the wedding and submit today’s date or a future date in India time.
- A single transaction creates the wedding and first administrator membership. Retrying the same request returns the saved wedding. The overview includes the names, location, date, countdown and signed-in member’s role.
- Returning members go directly to the overview. The initial access window ends seven days after the wedding day. Scheduled cleanup and ceremony-based rescheduling are pending.
- Signed-in visitors see a Dashboard link on the homepage. When the account changes across tabs, the workspace hides the previous account’s content and clears open drafts. The server rejects submissions from the previous account.
- Account details remain available when a wedding expires or is pending deletion. The account API returns `membership: null` and the wedding details endpoint returns HTTP 410.
- Invitations, photos, optional onboarding steps, saved drafts, settings and full dashboard features remain out of scope. Changes before creation do not survive a reload.
- Vijay manually confirmed sign-in and wedding creation. All 12 unit tests and 8 browser tests passed. The automated wedding tests used an isolated local database.

### 2026-12-17 · Account access — Manually tested

- Vijay confirmed that the account flows work in manual testing, including password recovery after the Atlas connectivity issue.
- Registration collects a name and email. The mailbox owner sets the password when verifying the email. Verification replaces any password on a pending account.
- Verification and reset links survive failed resends. Using a link invalidates other links for the same account, purpose and session version in the same database transaction.
- With [Atlas and Brevo configured](../README.md#accounts-with-mongodb-atlas-and-brevo), Chrome testing confirmed email verification, sign-in, session persistence across refreshes and sign-out across tabs. Signed-out visitors cannot access the welcome page. Signed-in users skip registration and sign-in.
- Passwords consisting only of spaces are rejected. Anyone who previously used such a password needs to reset it.
- Before launch, verify automatic session expiry and address email quotas, interrupted job recovery, production rate limits and legal pages.
- Profile management, invitations, wedding creation and the dashboard remain separate milestones.

### 2026-12-15 · Homepage — Complete

- Built the [homepage](../src/app/page.tsx) with responsive navigation, feature highlights, wedding website examples, a sample gallery and an FAQ.
- Added an [interactive planner preview](../src/app/planner-preview.tsx) where visitors can switch between ceremonies, guests, tasks and expenses for a sample wedding.

### 2026-12-14 · Project scaffold — Complete

- Set up the Next.js App Router, TypeScript, Tailwind CSS and folders for all 14 [product modules](PRD.md).
- Configured linting, formatting, type checking, Vitest and Playwright. The [README](../README.md) lists the development and verification commands.
