# Make My Marriage project status

The homepage and account access are complete for development. The planner preview uses sample data. Couples cannot yet create a wedding or save plans.

## Milestones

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
