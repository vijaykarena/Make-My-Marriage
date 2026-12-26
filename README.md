# Make My Marriage

A Next.js App Router wedding planner with a public homepage, a sample planner, account access and private wedding creation. The homepage can run without credentials.

## Local development

Use Node.js 24 LTS and npm 11. npm 10.8.2 failed during initial dependency resolution. From the repository root run

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). See `.env.example` for optional placeholders. Keep secrets in `.env.local`.

### Accounts with MongoDB Atlas and Brevo

Set these server-only values in the ignored `.env.local` file. Start from [the template](.env.example) if needed. Restart Next.js after editing it.

- Set `MONGODB_URI` to the Atlas driver connection string starting with `mongodb+srv://`. Set `MONGODB_DB_NAME` to the intended database. Use a database user with access to that database and allow the app's IP in Atlas.
- Set `BREVO_API_KEY` and `BREVO_SENDER_EMAIL` using a verified Brevo sender. Set `EMAIL_ENABLED=true` when ready to send real mail.
- Set `APP_BASE_URL` and `NEXTAUTH_URL` to the same origin. Use http://localhost:3000 in development and HTTPS in production. Development links must be opened on the same machine.
- Generate separate random values for `AUTH_SECRET` and `RATE_LIMIT_HMAC_SECRET`. Keep credentials out of Git and chat.
- For guest invitations, set `INVITATION_ENCRYPTION_KEY` to a separate random 32-byte key encoded in Base64 and `INVITATION_KEY_VERSION` to a label such as `v1`. Keep the same values across instances and restarts so members can recover existing links.
- On self-hosted production deployments, set `TRUSTED_CLIENT_IP_HEADER` to the header your trusted reverse proxy overwrites with a single client IP, such as `X-Real-IP` from `proxy_set_header X-Real-IP $remote_addr;` in NGINX. Keep the app server reachable only through that proxy. Missing or invalid client IPs cause rate-limited auth and invitation preview requests to fail. Vercel uses its managed `x-vercel-forwarded-for` header. Local development uses a shared bucket when no header is configured.

Registration, resend and password recovery require email configuration. The server stores a job in Atlas and attempts delivery through Brevo after returning an accepted response. The response does not guarantee delivery. Verification links expire after 24 hours and password reset links after 30 minutes. Production quota handling and recovery of interrupted jobs remain pending.

## Wedding setup

Sign in and choose **Create Our Wedding**. The form submits a confirmed date in India time. Creation saves the wedding and the first administrator together. Returning members land on `/dashboard`. Set `MAX_ACTIVE_WEDDINGS` only if a deployment needs a capacity limit.

Use **View sample wedding** on the dashboard to explore a read-only example. **Back to my wedding** returns to your workspace. Planned areas show **Coming soon** in the live view. Partner invitations are available in the dashboard overview and under **Family & team**.

Wedding administrators can manage partner invitations from the dashboard. When Brevo is enabled, the dashboard sends invitation email. When email is disabled, it creates a link for manual sharing. Partners sign in with the verified invited email, choose **Accept invitation**, and land on the shared dashboard as equal administrators. Review the [invitation API contract](docs/API_DESIGN.md) for API usage.

## Checks

- `npm run lint` runs ESLint.
- `npm run typecheck` generates route types and checks TypeScript.
- `npm run format:check` checks formatting. Use `npm run format` to apply Prettier. Both exclude `docs/`.
- `npm run build` creates a production build. Use `npm start` to serve it.

Run `npm test` for Vitest and `npm run test:e2e` for Playwright navigation checks. Use Playwright Chromium or set `CHROME_CHANNEL=chrome`. Tests simulate the email API and do not send mail.

Run `npm run test:invitations` for integration tests including partner and guest invitations, RSVP, planning records and registration. They use a temporary local MongoDB replica set and simulated email outcomes. Only `mongod` on PATH is required in addition to project dependencies.

Run `npm run test:invitation-email` to exercise invitation delivery, resend, registration, verification in another tab and acceptance in the same browser flow. It uses `mongod` and Playwright Chromium or `CHROME_CHANNEL=chrome`. The runner captures outbound Brevo messages in a temporary local mailbox with synthetic recipients.

Run `npm run build` and then `npm run test:wedding` for the isolated browser suite. It needs `mongod` on PATH and Playwright Chromium or `CHROME_CHANNEL=chrome`. The runner starts a temporary loopback replica set with synthetic accounts, disables email, tests the production build on a separate port and removes its test directory on exit. It does not use Atlas.

## Structure

- `src/app` holds routes and layouts.
- `src/modules` has one folder per [product module](docs/PRD.md). Keep module-specific components, hooks, schemas, types and services together.
- `src/components`, `src/lib`, `src/hooks`, `src/types`, `src/constants` and `src/utils` hold shared code. The `@/*` alias resolves to `src/*`.
- `src/models` is reserved for Mongoose models.
- `src/integrations` and `src/jobs` are reserved for provider adapters and job processing.
- `scheduler` and `scripts` are reserved for the external trigger and maintenance utilities.

See the [architecture baseline](docs/SYSTEM_DESIGN.md), [proposed database design](docs/DATABASE_DESIGN.md) and [draft API design](docs/API_DESIGN.md).
