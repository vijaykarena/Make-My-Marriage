# Make My Marriage project status

Signed-in couples can create a private wedding and return to its overview. The homepage planner remains a sample.

## Milestones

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
