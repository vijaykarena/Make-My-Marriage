# Make My Marriage

A Next.js App Router scaffold for a collaborative wedding planner. The home page displays the project name. No credentials or external services are needed.

## Local development

Use Node.js 24 LTS and npm 11. npm 10.8.2 failed during initial dependency resolution. From the repository root run

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). See `.env.example` for optional placeholders. Keep secrets in `.env.local`.

## Checks

- `npm run lint` runs ESLint.
- `npm run typecheck` generates route types and checks TypeScript.
- `npm run format:check` checks formatting. Use `npm run format` to apply Prettier. Both exclude `docs/`.
- `npm run build` creates a production build. Use `npm start` to serve it.

The test suites are empty. Once tests exist, run `npm test` for Vitest in `tests/unit` and `tests/integration`. Run `npm run test:e2e` for Playwright in `tests/e2e` after installing the browser binaries.

## Structure

- `src/app` holds routes and layouts.
- `src/modules` has one folder per [product module](docs/PRD.md). Keep module-specific components, hooks, schemas, types and services together.
- `src/components`, `src/lib`, `src/hooks`, `src/types`, `src/constants` and `src/utils` hold shared code. The `@/*` alias resolves to `src/*`.
- `src/models` is reserved for Mongoose models.
- `src/integrations` and `src/jobs` are reserved for provider adapters and job processing.
- `scheduler` and `scripts` are reserved for the external trigger and maintenance utilities.

See the [architecture baseline](docs/SYSTEM_DESIGN.md), [proposed database design](docs/DATABASE_DESIGN.md) and [draft API design](docs/API_DESIGN.md).
