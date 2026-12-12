# Make My Marriage — Product Requirements Document (PRD)

**Version 1.0 · 03 December 2026**

Plan together. Celebrate without the chaos.

A responsive, family-first wedding management application for Indian couples. This PRD converts the 14 approved modules and final product decisions into a functional baseline for design, development and acceptance testing.

| **Document control** | **Value**                                                                                                      |
|----------------------|----------------------------------------------------------------------------------------------------------------|
| Version / date       | 1.0 / 03 December 2026                                                                                         |
| Scope status         | Feature scope approved; PRD baseline for review                                                                |
| Primary audience     | Couples planning middle-class Indian weddings                                                                  |
| Delivery context     | Solo developer; personal use and availability to other couples; no monetization or analytics                   |
| Constraints          | English; responsive web; zero-cost operation wherever feasible; luxurious traditional Indian wedding aesthetic |
| Not in this document | Technology stack, system architecture, database schema, APIs, provider selection and final UI designs          |

## Reading guide

- [Product context & scope](#product-context--scope)
- [Roles & permissions](#roles--permissions)
- [Functional requirements](#functional-requirements)
- [Cross-cutting requirements](#cross-cutting-requirements)
- [Release gates & decisions deferred](#release-gates--decisions-deferred)

Basis: approved feature review and final Q&A supplied by the product owner. FR = functional requirement; AC = acceptance criterion. All modules are in MVP scope; delivery may be incremental. Unspecified operating limits are intentionally deferred.

## Product context & scope

### Problem and objective

Indian wedding planning is fragmented across conversations, spreadsheets, notebooks and family members. Multiple ceremonies, different guest schedules, shared responsibilities and vendor payments make it difficult to maintain a current picture of the wedding. Make My Marriage provides a single shared workspace and a separate guest-facing experience.

### Goals

- Help the couple coordinate ceremonies, family responsibilities, guests, vendors and payments without repeated data entry.

- Enable family members to volunteer for work rather than wait for manual assignment.

- Allow invitees to respond, see their own invitations and share photos without an account.

- Give couples an elegant public website and a controlled, temporary gallery.

- Keep operations within free-service constraints where possible, without commercial subscriptions or product analytics.

### Users and primary journeys

| **User**       | **Primary journey**                                                                                                                   |
|----------------|---------------------------------------------------------------------------------------------------------------------------------------|
| Bride / groom  | Register → create workspace → invite partner → add events → invite managers → plan, publish, invite guests → export → delete/expire.  |
| Family manager | Accept invite → join shared workspace → claim tasks → update planning records → moderate photos → export before expiry.               |
| Invited guest  | Open unique link → review invited events → submit RSVP once → access authorized gallery → upload/download approved photos.            |
| Public visitor | Open published website → view couple and all non-cancelled events → view explicitly public photos; no private records or RSVP access. |

### Explicitly out of scope

Monetization, platform administration dashboard, product analytics, professional planner accounts, vendor marketplace/login/online booking, fixed or separate family budgets, expense approvals, actual payments, manual task assignment, custom manager permissions, guest accounts or guest RSVP editing, permanent archives, video, facial recognition and drag-and-drop website building.

Deferred: AI assistance, accommodation allocation, transportation logistics, catering/menu planning, gifts/Shagun, inventory, automated WhatsApp/SMS, QR check-in, native apps, multilingual and international-specific support.

### Qualitative success

A real couple can complete the planning-to-cleanup journey; managers can collaborate; guests can respond without sign-up. Validate via scenario testing and optional direct feedback, not analytics instrumentation.

## Roles & permissions

Exactly two authenticated wedding roles: Admin (bride/groom, equal ownership) and Manager (family member, fixed permissions). Guests and public visitors have no account requirement. Each workspace has at most two admins. The manager role is identical for every manager.

| **Capability**                                         | **Admin** | **Manager** | **Guest / public**   |
|--------------------------------------------------------|-----------|-------------|----------------------|
| Create workspace; invite partner; edit wedding profile | Yes       | No          | No                   |
| Invite, revoke or remove managers                      | Yes       | No          | No                   |
| View dashboard and all tasks                           | Yes       | Yes         | No                   |
| Manage events, guests, expenses and vendors            | Yes       | Yes         | No                   |
| Create/edit/delete tasks; claim own tasks              | Yes       | Yes         | No                   |
| Release own task; complete own task                    | Yes       | Yes         | No                   |
| Override abandoned tasks / completion                  | Yes       | No          | No                   |
| Send invitations; view/correct RSVPs                   | Yes       | Yes         | Own RSVP once\*      |
| Configure, publish, unpublish or delete website        | Yes       | No          | Public view only     |
| Upload photos; view/download approved gallery          | Yes       | Yes         | Invited guest only\* |
| Moderate photos and manage albums                      | Yes       | Yes         | No                   |
| Select photos for public website                       | Yes       | No          | Public view only     |
| Delete entire gallery or workspace                     | Yes       | No          | No                   |
| Export wedding records                                 | Yes       | Yes         | No                   |

\*Valid personalized guest link required; public visitors cannot access private RSVP or gallery. Managers have access to financial and guest records; invite trusted family members only.

### Authorization rules

Enforce workspace membership and role on every private operation, not only in the interface. Invitation access must be scoped to the relevant wedding and guest record. Removed members immediately lose workspace access; the public site remains public only while published and unexpired.

Proposed implementation-neutral clarifications: both admins may claim tasks, managers may manage ordinary album/photo records but not delete the whole gallery, and managers may export records they already have permission to view. No new role is introduced. See page 12 for defaults awaiting confirmation.

## Functional requirements

### Foundation

#### 01 Authentication & user profile

Provide secure accounts for couples and invited family members.

**FR-01.01** Support registration, email verification, login, logout, password recovery/reset and secure session handling.

**FR-01.02** Support profile name, email, optional phone and profile photograph; allow profile editing and password changes.

**FR-01.03** Allow users to accept valid partner or manager invitations after authentication. Reject expired, revoked or mismatched invitations.

**FR-01.04** Allow account deletion with explicit confirmation; protect the active workspace ownership rules (see lifecycle). Guests never need to register.

##### Acceptance criteria

**AC-01.01** A new user verifies email, signs in, updates profile and resets a forgotten password; invalid or expired reset links cannot be used.

**AC-01.02** An unauthenticated visitor cannot access private wedding data; a manager can join only through a valid invitation.

#### 02 Wedding workspace & onboarding

Create one shared wedding workspace for a couple and their family.

**FR-02.01** Collect bride/groom names, wedding title, primary date, city/location, optional description, photos and cover image; create a unique workspace identifier.

**FR-02.02** Only a couple member can initiate workspace creation. Limit to one active wedding per couple; invite the second admin into the same workspace.

**FR-02.03** Allow partner invitation resend/revoke, acceptance and equal ownership; cap admins at two and prevent duplicate membership.

**FR-02.04** Guide onboarding through optional events, checklist import and manager invitations; allow optional steps to be skipped.

**FR-02.05** Admins may edit wedding details, view members, and request confirmed workspace deletion. Display countdown to primary wedding date.

##### Acceptance criteria

**AC-02.01** One partner creates a workspace and the other accepts an invitation; both see the same data and have equal rights.

**AC-02.02** A duplicate active wedding or third admin is prevented; optional onboarding steps do not block dashboard access.

### Shared planning workspace

#### 03 Wedding dashboard

Provide a current operational overview, not product usage analytics.

**FR-03.01** Display couple information, wedding countdown, upcoming ceremonies, event count and preparation progress.

**FR-03.02** Display household/member totals and RSVP summary; distinguish event attendance counts from invitation counts.

**FR-03.03** Display total recorded expenses, amounts paid and outstanding amounts, vendor overview and manager overview.

**FR-03.04** Display available, claimed, completed and overdue tasks, recent workspace activities and pending photo approvals.

**FR-03.05** Provide quick actions and navigation to relevant records; reflect updates across modules and handle empty states.

##### Acceptance criteria

**AC-03.01** An added expense, completed task or submitted RSVP updates its corresponding dashboard summary without duplicate entry.

**AC-03.02** An empty workspace shows actionable empty states, zero counts and no misleading progress; both roles see the shared overview.

#### 04 Manager & family management

Enable family collaboration through one fixed Manager role.

**FR-04.01** Admins invite family by email or shareable invitation link; view pending and accepted invitations, resend or revoke pending invitations.

**FR-04.02** Allow invited users to accept and join the existing workspace; list managers and their contact information.

**FR-04.03** Allow both roles to view manager task contributions and completion status; all managers have identical permissions.

**FR-04.04** Only admins can remove managers; removal revokes access and releases unfinished claimed tasks to the available pool.

##### Acceptance criteria

**AC-04.01** A valid invite creates one manager membership; reusing or revoking the invite cannot create additional access.

**AC-04.02** When a manager is removed, private access ends and unfinished tasks become available while completed task history remains until wedding deletion.

### Ceremonies & shared responsibilities

#### 05 Wedding event management

Support custom and predefined Indian ceremonies.

**FR-05.01** Create, edit, delete or cancel events; predefined types include engagement, Mehendi, Haldi, Sangeet, Garba, wedding, reception and Pooja/ritual; allow custom types.

**FR-05.02** Capture name, date, start time, optional end time, venue, address, map link, optional description, dress code and cover image.

**FR-05.03** Provide chronological timeline and calendar views; filter upcoming, ongoing, completed and cancelled events.

**FR-05.04** Show associated tasks, invited guests, RSVP counts, expenses, vendors and event albums; do not duplicate records.

**FR-05.05** Publish all non-cancelled events to the public site when published; propagate schedule changes to affected invitations and expiration calculations.

##### Acceptance criteria

**AC-05.01** A custom event appears in the timeline and public site; an invitation only lists events selected for that guest.

**AC-05.02** Cancelling or rescheduling an event updates public/invited schedules and recalculates the final-event expiry as applicable.

#### 06 Collaborative task planner

Let family members choose responsibilities; no manual assignment.

**FR-06.01** Admins and managers create, edit and delete tasks; capture title, description, creator, optional event, due date, priority (low/medium/high) and optional subtasks.

**FR-06.02** Statuses: Available → In progress → Completed. Track one claimant at a time; support claim, release, completion and reopen.

**FR-06.03** Admins and managers may claim tasks for themselves. Only the owner or an admin can complete a claimed task; the owner or admin may release it.

**FR-06.04** Show all tasks, my tasks, available, in-progress, completed, overdue and event-specific views; provide list and Kanban views.

**FR-06.05** Offer an optional predefined Indian wedding checklist; avoid unintended duplicate imports; release unfinished tasks if the owner is removed.

##### Acceptance criteria

**AC-06.01** Two concurrent claims for the same task yield exactly one owner; the other receives a clear message.

**AC-06.02** Releasing returns a task to Available; completing updates dashboard counts; no workflow assigns a task to another person.

### Expenses & guest lists

#### 07 Expense tracker

Track agreed costs and manually recorded payments, not budgets.

**FR-07.01** Create, edit, delete and categorize expenses; support custom categories, event/vendor links, expense date, notes and optional receipt.

**FR-07.02** Record total agreed amount in INR, payment date, payer, payment method (cash, UPI, bank transfer, card, other) and optional due date.

**FR-07.03** Record multiple advance/installment payments; allow correction or removal of payment records; calculate paid and outstanding totals and unpaid/partial/paid status.

**FR-07.04** Provide category-, event- and vendor-wise summaries, search/sort/filter and CSV export. Vendor payment summaries derive from linked expenses, not separate ledgers.

**FR-07.05** Validate non-negative amounts; prevent accidental overpayment entries or reduction of an expense below recorded payments without correction.

##### Acceptance criteria

**AC-07.01** An INR 80,000 expense with 20,000 and 30,000 installments displays 50,000 paid and 30,000 outstanding; editing a payment recalculates totals.

**AC-07.02** CSV contains expense and payment details; no payment is actually transferred and no budget approval is required.

#### 08 Guest management

Support invitations to individuals and households efficiently.

**FR-08.01** Create, edit and remove individual/family invitation records with guest/family name, optional contact person, email/phone, side (bride/groom/mutual), category, invited member count and notes.

**FR-08.02** Select one or more invited events per record; support predefined/custom guest categories and optional contact details.

**FR-08.03** Provide search, sort, filters, bulk selection/actions, CSV import, downloadable sample and CSV export.

**FR-08.04** Validate imported rows and report errors; flag potential duplicate contacts/names for review without silently merging distinct households.

**FR-08.05** Display invite sending and RSVP statuses, household/individual and invited-member counts, side-wise counts and per-event attendance.

##### Acceptance criteria

**AC-08.01** A household of four without email can be created and receive a shareable invitation; an invalid import row is identified without silently corrupting records.

**AC-08.02** Event-wise guest totals reflect invited members and actual responses, rather than counting each household as one attendee.

### Invitations & communication

#### 09 Digital invitations & RSVP

Enable personalized, registration-free, one-time guest responses.

**FR-09.01** Generate unique, difficult-to-guess, revocable guest links; preview personalized invitations with only invited events; copy/share links or send/resend individual and bulk email invitations.

**FR-09.02** Provide guest-specific event schedule, details and RSVP form. Guests accept/decline each invited event and enter attendee count up to invited limit.

**FR-09.03** Require review and confirmation before one final RSVP submission; lock guest-side changes and prevent duplicate submissions; support optional RSVP deadlines.

**FR-09.04** Allow admins and managers to record phone responses and correct submitted RSVPs; record who changed the response and when.

**FR-09.05** View invitation sending status and event-wise RSVPs; send reminders to pending guests. Revoked/expired links cannot expose private records.

##### Acceptance criteria

**AC-09.01** A family invited to two of six events sees only two events in its personalized invitation and can submit attendance for both once.

**AC-09.02** Repeated submission does not create another response; a permitted member can correct it and dashboard counts update; another guest cannot access it.

#### 10 Email communication & notifications

Communicate essential updates while respecting free service quotas.

**FR-10.01** Send verification/reset, partner/manager invites, guest invites, RSVP reminders, important event changes, task deadlines, payment reminders, expiration and deletion notices.

**FR-10.02** Provide in-app notifications for member joins, new/completed/overdue tasks, guest responses, upcoming events, payments, moderation and expiration.

**FR-10.03** Support read/unread state, mark all read and links to relevant records. Track queued/sent/failed email states where known; do not claim confirmed delivery without evidence.

**FR-10.04** Queue quota-limited messages until reset; expose sending state and manual invitation-link fallback. Suppress stale, revoked or expired messages and avoid duplicate sends.

##### Acceptance criteria

**AC-10.01** When quota is exhausted, pending invitations remain queued and their links can still be copied; eligible messages resume after reset.

**AC-10.02** Failed sends are visible; repeated processing does not send duplicate notifications for the same event; expired invitations are not emailed.

### Vendor discovery & public presence

#### 11 Vendor discovery & management

Find actual nearby wedding businesses through an integrated map/list experience.

**FR-11.01** Search free-text keywords (e.g. DJ) and categories using consented current location, wedding location or manually chosen city/locality; support radius selection.

**FR-11.02** Show live matching results as list/map with vendor name, location, distance and rating/contact details when available; filter by distance/rating, view details and open directions.

**FR-11.03** Shortlist search results or add vendors manually. Manage own notes, category, contacts, quotations, booking documents and event links; track shortlisted/contacted/booked/cancelled status.

**FR-11.04** Derive payment summaries from linked expenses. Respect provider display, attribution and storage restrictions; retain only permitted external fields and user-entered data.

**FR-11.05** Support denied location, no results, provider outage and quota limit states; manual records remain usable. Evaluate Google and free alternatives at system design; no uncontrolled charges.

##### Acceptance criteria

**AC-11.01** A user searches for DJ near a chosen city and sees actual available matching vendors on a map/list; can shortlist a result and associate it with Sangeet.

**AC-11.02** If location is denied or search is unavailable, manual location or manual vendor entry remains available; no invented search results are displayed.

#### 12 Public wedding website

Publish a polished public site using three prebuilt traditional themes.

**FR-12.01** Admins select/preview/switch Royal Heritage, Floral Elegance or Timeless Tradition; edit title, couple photos, introductions, optional story and optional public contacts.

**FR-12.02** Provide unique URL, draft, preview, publish, unpublish, share and delete; show countdown, all non-cancelled events, venues/directions, dress codes, explicitly public approved photos and branding.

**FR-12.03** Automatically reflect event changes; warn admins about public schedules and venue details before publishing; state attendance is invitation-only.

**FR-12.04** Never expose private planning records, guest lists or RSVP data; expire at workspace expiry. Only admins edit/publish/unpublish/delete.

##### Acceptance criteria

**AC-12.01** Publishing makes the site visible without sign-in; switching themes retains content; an event update appears on the published page.

**AC-12.02** A public visitor cannot retrieve private guest data or submit RSVP without a valid link; unpublished/expired sites are inaccessible.

### Memories & wedding completion

#### 13 Wedding photo gallery

Collect guest photographs temporarily with moderation and privacy.

**FR-13.01** Create event-wise and custom albums; rename/delete albums; allow multi-upload, preview, full-screen viewing, individual/selected/album downloads subject to size limits.

**FR-13.02** Allow admins, managers and invited guests to upload JPEG, PNG or WebP via authorized access; validate file type/size, compress images and enforce per-wedding storage and upload rate limits; no video.

**FR-13.03** Keep new uploads pending; uploader and moderators can see pending photos; admins/managers approve or reject, and only approved photos appear to authorized guests.

**FR-13.04** Admins explicitly select approved photos for public website; approval alone is not public visibility. Allow revocation/deletion; admins alone may delete the entire gallery.

**FR-13.05** Show storage usage; block uploads at capacity until space is freed, without automatic photo deletion; allow safe downloads before expiry.

##### Acceptance criteria

**AC-13.01** A guest uploads a valid photo; other guests cannot view it until approval; public visitors cannot see it unless explicitly published.

**AC-13.02** When storage is exhausted new uploads are blocked with a clear message; deleting eligible files frees capacity; invalid files are rejected.

#### 14 Wedding lifecycle & deletion

Remove the entire wedding workspace seven days after its final event.

**FR-14.01** Display active/post-wedding/expiring states and countdown. Calculate expiration seven days after final non-cancelled event; update when schedule changes.

**FR-14.02** Notify the couple three days and 24 hours before expiration; provide prominent warning and exports of guests, tasks and expenses plus gallery downloads.

**FR-14.03** Allow either admin to delete workspace early after explicit confirmation; notify partner and revoke access immediately; admins may also delete gallery/site early.

**FR-14.04** At expiry disable workspace access, site, invitations and gallery; remove all wedding records, media, memberships and wedding notifications. Keep personal accounts; no archived workspace.

**FR-14.05** Ensure cleanup retries after failure; backup deletion follows a documented retention limit; do not restore expired data to active access.

##### Acceptance criteria

**AC-14.01** If final reception ends on 14 February, expiry is seven days later; rescheduling the last event updates countdown and reminders.

**AC-14.02** At expiry or confirmed early deletion all wedding links stop working, associated data is cleaned up, and personal accounts remain available.

## Cross-cutting requirements

| **ID / area**           | **Requirement**                                                                                                                                                                                                          |
|-------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| NFR-01 · Security       | Enforce authorization and workspace isolation on every request; protect sessions, credentials and invitation tokens; rate-limit sensitive actions. Never log secrets or private invitation URLs.                         |
| NFR-02 · Privacy        | Collect only necessary data; protect guest contacts, finances and nonpublic photos; show privacy notice, terms, upload consent expectations and deletion rules. Provide account deletion and reporting/feedback channel. |
| NFR-03 · Accessibility  | Responsive mobile/tablet/desktop layout; keyboard operation, visible focus, labelled fields, readable contrast and error messages; avoid colour-only status indicators.                                                  |
| NFR-04 · Reliability    | Clear loading/empty/error states; safe retries for imports, invitations, claims, uploads and cleanup; prevent duplicate mutations and avoid lost updates.                                                                |
| NFR-05 · Data integrity | Validate dates, positive attendee counts, allowed statuses, event links and money precision. Derive summaries from source records; do not silently remove linked expenses/tasks when deleting events/vendors.            |
| NFR-06 · Cost controls  | Bound external service consumption; enforce map/email/upload quotas; degrade gracefully without unexpected paid usage. No paid dependency assumed viable until verified.                                                 |
| NFR-07 · Performance    | Keep ordinary planning interactions responsive on typical mobile networks; paginate large lists, optimize photo previews and avoid unbounded bulk downloads. Quantitative targets follow system design.                  |
| NFR-08 · Operations     | Minimal error/failure logging and cleanup verification; restrict operational access. No user tracking, usage analytics or platform administration dashboard.                                                             |
| NFR-09 · UX consistency | Traditional luxurious Indian aesthetic, English copy, INR, local dates/times, consistent navigation and confirmations for destructive actions.                                                                           |

### Cross-module consistency rules

An event is the common reference for invitations, tasks, expenses, vendors and photo albums. RSVP totals are event-specific and do not double-count households. Vendor payment totals derive from expenses. Public content is a controlled projection of wedding records, never the private workspace itself.

Review destructive actions before confirming, preserve independent records where feasible, and inform users if linked items must be detached or cancelled. Critical actions such as task claims and RSVP submissions must be safe against concurrent requests.

### Data exports

CSV exports for guest records, tasks and expense/payment details; photo downloads for approved media. Protect exports with existing role checks and warn that downloaded copies cannot be remotely deleted by the application.

## Release gates & decisions deferred

### Incremental delivery plan

| **Stage**               | **Scope / exit condition**                                                                                               |
|-------------------------|--------------------------------------------------------------------------------------------------------------------------|
| 1 · Foundation          | Modules 01–04: authentication, workspace, roles, managers and dashboard shell; isolation verified.                       |
| 2 · Planning            | Modules 05–08 and manual vendor records: events, task claims, expenses, guest import/export; shared summaries correct.   |
| 3 · Guest experience    | Modules 09–12: invitations/RSVP, email, live vendor discovery and website; access and free-service fallback tested.      |
| 4 · Memories and expiry | Modules 13–14: moderation, storage limits, exports, seven-day cleanup and early deletion; end-to-end lifecycle verified. |

### Decisions for system design (not selected here)

Map provider and free-use viability (including billing exposure, attribution, data retention and India coverage); email provider, sender verification and quota/reset limits; photo/document storage provider, compression quality, per-wedding capacity, file and download limits; hosting, technology stack, architecture, API/database design, backup retention and cleanup scheduling.

### Proposed defaults for unspecified edge cases

Use the final scheduled non-cancelled event end time in wedding-local time; if missing, use end of its date. If there are no active events, fall back to the primary wedding date. No guest RSVP edits; if a new event is added after submission, an admin/manager records the response manually. Reopened tasks return to Available; linked event deletion requires confirmation and detaches independent records or revokes affected invitations as appropriate.

If an admin requests account deletion while owning an active wedding, require explicit workspace resolution first; manager account deletion releases unfinished tasks. These are proposed safeguards, not separately approved product decisions. Exact limits and time targets remain open; no guarantee of free third-party operation is made.

### Release acceptance / definition of done

All 14 module acceptance criteria pass; two admins and multiple managers complete a representative wedding journey; guest/public isolation, one-time RSVP, concurrent claims, quotas, upload moderation, export and deletion are verified. No unresolved critical privacy/security or data-loss issues. Integrated vendor discovery must be validated against a safe cost model before launch; if not feasible, obtain explicit scope approval rather than silently remove it.

Next document: user journeys and workflows / information architecture, followed by UI/UX and system design. This PRD is the product baseline; subsequent scope changes require explicit approval.
