# Make My Marriage — System Design & Architecture

**Version 1.0 | 09 December 2026 | Approved architecture baseline**

> Plan together. Celebrate without the chaos.

| Document control | Value |
|---|---|
| Product baseline | Make My Marriage PRD v1.0 (03 December 2026) |
| Architecture approval | All 23 selections and six supporting decisions approved; final revision replaces direct native-driver application access with Mongoose |
| Product scope | All 14 approved MVP modules; no monetization, analytics or platform administration dashboard |
| Delivery context | Solo developer; personal/non-commercial responsive English web application for Indian weddings |
| Cost objective | ₹0 monthly infrastructure expenditure; conditional providers must pass feasibility gates |
| Status | Core architecture confirmed; provider viability, detailed schemas, API contracts and operational validation pending |
| Repository destination | `docs/SYSTEM_DESIGN.md` alongside `docs/PRD.md` |

## Contents

1. [Architecture decisions](#1-architecture-decisions)
2. [Design goals and capacity](#2-design-goals-and-capacity)
3. [High-level design](#3-high-level-design)
4. [Code organization and low-level design](#4-code-organization-and-low-level-design)
5. [Identity, access and workspace isolation](#5-identity-access-and-workspace-isolation)
6. [Database architecture](#6-database-architecture)
7. [REST API and frontend contracts](#7-rest-api-and-frontend-contracts)
8. [Module-level design and PRD traceability](#8-module-level-design-and-prd-traceability)
9. [Critical workflows and consistency](#9-critical-workflows-and-consistency)
10. [Email and notifications](#10-email-and-notifications)
11. [Media and gallery architecture](#11-media-and-gallery-architecture)
12. [Vendor discovery](#12-vendor-discovery)
13. [Background jobs](#13-background-jobs)
14. [Wedding expiration and deletion](#14-wedding-expiration-and-deletion)
15. [Security and privacy](#15-security-and-privacy)
16. [Performance, capacity and costs](#16-performance-capacity-and-costs)
17. [Deployment and operations](#17-deployment-and-operations)
18. [Testing and release plan](#18-testing-and-release-plan)
19. [Feasibility gates and open implementation details](#19-feasibility-gates-and-open-implementation-details)
20. [Decision records and references](#20-decision-records-and-references)

**Reading convention:** CONFIRMED means approved by the product owner; CONDITIONAL means the preferred service is approved only if feasibility and cost safeguards pass; PROPOSED means an implementation default or contract to validate in detailed design, not a new product decision. Diagrams use Mermaid, renderable in compatible Markdown viewers (e.g. GitHub). All code and schemas are design illustrations, not tested implementation code.

---

## 1. Architecture decisions

| Area | Decision | Status |
|---|---|---|
| Architecture | Single full-stack monolith, minimal route-based structure | CONFIRMED |
| Framework/runtime | Next.js App Router, React, Node.js LTS, TypeScript | CONFIRMED |
| Data access | MongoDB Atlas + Mongoose; native driver underneath Mongoose only, no separate application data-access stack | CONFIRMED |
| Validation | Zod at application boundaries, Mongoose schema validation and MongoDB constraints | CONFIRMED |
| Authentication | Auth.js Credentials provider, JWT cookie sessions, custom registration/verification/password reset; Argon2id | CONFIRMED |
| Authorization | Fixed Admin/Manager permissions per wedding; one active membership per account; max two equal admins | CONFIRMED |
| API | Versioned REST, direct server-side reads through shared authorized functions when appropriate | CONFIRMED |
| UI | Tailwind CSS, shadcn/ui, React Hook Form, three wedding themes | CONFIRMED |
| State | TanStack Query, React local state; Zustand only if needed | CONFIRMED |
| Collaboration | Refetch on focus, cache invalidation, 20–30 s polling of relevant visible screens | CONFIRMED design default |
| Hosting | Vercel Hobby, Node.js functions, free subdomain | CONFIRMED preference; verify plan eligibility and limits |
| Environments | Separate Atlas development and production projects/free clusters | CONFIRMED preference; verify provisioning |
| Email | Brevo Free, no purchased domain; persistent queue and manual link fallback | CONDITIONAL |
| Storage | Cloudflare R2 private Standard storage; direct uploads; compressed photos only, max dimension ~1920 px | CONDITIONAL provider; CONFIRMED media approach |
| Media quota | 250 MB total wedding media, roughly 500 compressed photos | CONFIRMED initial target |
| Maps | Google Places + Google Maps, only after billing and policy checks; evaluate OSM alternatives if unsuitable | CONDITIONAL |
| Scheduling | Cloudflare Worker Cron Trigger every 5 minutes, calls protected Next.js job processor | CONFIRMED design; verify free execution |
| Queue | MongoDB jobs, bounded batches, leases, retries, idempotency | CONFIRMED |
| Backup | Encrypted, short-retention backups if feasible at zero cost | CONDITIONAL |
| Testing/CI | Vitest, Playwright, GitHub Actions, Vercel | CONFIRMED |
| Initial scale | Up to 10 simultaneous active weddings; 50 concurrent users design target | CONFIRMED assumptions, not benchmarked |

### 1.1 Architectural boundaries

- One business application and deployment. Next.js may execute individual requests in separate serverless instances; this does not make the application a microservice architecture.
- One shared logical production database; tenant isolation by `weddingId`. Development and preview never use production data.
- Cloudflare's scheduled Worker is a thin trigger, not a second backend. Email, maps and object storage are external infrastructure integrations.
- Avoid Express, NestJS, Prisma, a parallel native-driver repository layer, Redis, BullMQ, Kafka, WebSockets, Redux, GraphQL and Kubernetes. Do not require Docker locally.
- Do not introduce mandatory controller/repository classes or service abstractions for trivial CRUD. Extract shared rules only when they are reused or complicated.
- Do not freeze package versions before verifying compatibility. Pin a compatible stable Next.js/React/Node LTS/Auth.js/Mongoose combination in the lockfile after a clean build and deployment smoke test. No paid service or custom domain is assumed.

## 2. Design goals and capacity

### 2.1 Functional and operational goals

Support a couple from registration through planning, ceremonies, guest responses and photo collection to irreversible wedding deletion. Preserve the approved PRD, notably self-claimed tasks, household invitations, event-specific RSVP, manually recorded installments, all non-cancelled events on a public website and moderation before guest photo visibility.

Prioritize correctness of access control, expense totals, task ownership, quota enforcement and cleanup over optimization or instant synchronization. A usable first release must pass all PRD acceptance criteria, not just successfully deploy.

### 2.2 Initial workload assumptions

| Resource | Per wedding | Ten weddings |
|---|---:|---:|
| Admins | 2 | 20 |
| Managers | 20 | 200 |
| Invited people (not necessarily invitation records) | 1,000 | 10,000 |
| Events | 20 | 200 |
| Tasks | 300 | 3,000 |
| Expenses | 500 | 5,000 |
| Photos (approximate) | 500 | 5,000 |
| Wedding media | 250 MB | 2.5 GB |

50 concurrent users; ordinary API p95 target below 500 ms excluding external provider calls and cold starts; standard page load target ~3 s on reasonable networks. These are initial engineering targets, not contractual SLAs or tested capacity. Count invite records and attendee headcounts separately. Global usage is shared across all weddings and test environments when provider credentials are shared.

### 2.3 Non-goals

No payment processing, budget planning, marketplace, professional planner accounts, vendor login, user analytics, permanent archive, guest registration, custom manager permissions, manual task assignment, AI, native apps, videos or independent worker fleet. Other PRD exclusions/deferred features remain unchanged.

## 3. High-level design

```mermaid
flowchart TB
    A[Couple and managers] --> UI
    G[Invited guests] --> UI
    P[Public visitors] --> UI
    subgraph V[Vercel - Next.js monolith]
      UI[App Router UI and server rendering]
      API[REST route handlers - Node.js]
      AUTH[Auth.js and authorization guards]
      LOGIC[Shared domain functions and critical services]
      DATA[Mongoose models and connection]
      INT[Provider integration utilities]
      JOB[Protected job processing route]
      UI --> API
      UI -->|Authorized server reads| LOGIC
      API --> AUTH --> LOGIC
      LOGIC --> DATA
      LOGIC --> INT
      JOB --> LOGIC
    end
    DATA --> DB[(MongoDB Atlas)]
    INT --> R2[(Private object storage - R2 conditional)]
    INT --> MAIL[Brevo conditional]
    INT --> MAP[Google Places conditional]
    CRON[Cloudflare scheduled Worker] -->|Authenticated trigger| JOB
    G -->|Authorized direct upload/download| R2
    A -->|Authorized direct upload/download| R2
    UI -.->|Restricted browser map key| MAP
```

### 3.1 Trust and execution boundaries

| Boundary | Responsibility |
|---|---|
| Browser | Render UI, validate for usability, compress images, initiate authenticated REST operations; never decide permissions or final payment/RSVP totals |
| Next.js Node.js routes | Auth, input validation, tenant scoping, business invariants, provider access, response projection |
| Server Components | Authorized server reads via shared functions; no direct serialization of raw private models to clients |
| MongoDB Atlas | Durable source of truth for user, wedding, planning, metadata, quota counters and jobs |
| Private object storage | Media bytes only; never authoritative for moderation or access decisions |
| Email/maps | External service calls with restricted credentials and quota checks |
| Scheduler | Authenticated periodic invocation; no tenant business logic or DB credentials |

All external operations are fallible. Database changes and provider effects are not one atomic transaction; use durable job/outbox records and compensating cleanup. Never hold MongoDB transactions open during network requests.

## 4. Code organization and low-level design

Minimal Next.js route-based architecture with reusable server-only helpers and selected services.

```text
make-my-marriage/
├── docs/
│   ├── PRD.md
│   └── SYSTEM_DESIGN.md
├── public/
├── src/
│   ├── app/
│   │   ├── (marketing)/
│   │   ├── (auth)/
│   │   ├── (dashboard)/dashboard/
│   │   ├── w/[slug]/
│   │   ├── invitation/[token]/
│   │   ├── join/[token]/
│   │   ├── api/
│   │   │   ├── auth/[...nextauth]/route.ts
│   │   │   ├── v1/
│   │   │   │   ├── auth/
│   │   │   │   ├── users/
│   │   │   │   ├── weddings/[weddingId]/
│   │   │   │   │   ├── managers/
│   │   │   │   │   ├── dashboard/
│   │   │   │   │   ├── events/
│   │   │   │   │   ├── tasks/
│   │   │   │   │   ├── expenses/
│   │   │   │   │   ├── guests/
│   │   │   │   │   ├── invitations/
│   │   │   │   │   ├── vendors/
│   │   │   │   │   ├── website/
│   │   │   │   │   └── gallery/
│   │   │   │   ├── guest/
│   │   │   │   └── notifications/
│   │   │   └── internal/jobs/process/route.ts
│   │   ├── layout.tsx
│   │   └── globals.css
│   ├── auth.ts
│   ├── models/          # Mongoose schemas/models
│   ├── schemas/         # Zod request and form schemas
│   ├── lib/             # db, authz, DTOs, API errors, crypto, config
│   ├── services/        # only complex or reusable domain operations
│   ├── integrations/    # email, storage, maps adapters (thin)
│   ├── jobs/            # claim, handlers, retries, cleanup
│   ├── components/      # ui, layouts, common, wedding templates
│   ├── hooks/
│   ├── types/
│   ├── constants/
│   └── utils/
├── scheduler/           # small Cloudflare Worker and cron config
├── scripts/             # indexes, seed, maintenance, optional backup
├── tests/{unit,integration,e2e}/
├── .github/workflows/
├── .env.example
├── next.config.ts
├── package.json
└── README.md
```

The exact file names may change without changing architecture. Routes use resource-specific names; no need for separate folders for controllers and repositories. Keep secrets and Mongoose imports behind `server-only` modules. All routes accessing Mongoose, crypto native modules or storage SDKs use Node.js runtime, not Edge. Reuse models with `mongoose.models` during hot reload and cache an in-flight connection promise per runtime instance (clear on failure). Do not connect/disconnect per request; bound pool sizes and test aggregate connections under serverless scale-out.

### 4.1 Request execution

```mermaid
flowchart LR
    C[Client request] --> R[Route handler]
    R --> A[Identity and authorization]
    A --> Z[Zod validation and normalization]
    Z --> S[Domain rules and service if needed]
    S --> M[Mongoose scoped operation]
    M --> D[Response DTO]
    D --> C
```

Parse only bounded input before authentication if required. Resolve identity and membership, validate IDs and permitted fields, recheck invariants on writes, perform database operations, project explicit DTOs, and map errors. For a direct Server Component read, reuse the same guarded data function and DTO; do not call the application's own HTTP API just to render a server page [R1].

### 4.2 Cross-cutting shared helpers

`requireUser`, `requireWeddingMember`, `requireWeddingAdmin`, `requireActiveWedding`, `requireGuestAccess`, `requireInternalJobAuth`, `parseObjectId`, `toPublicWeddingDTO`, `toGuestInvitationDTO`, `apiError`, `reserveQuota`, and `enqueueJob`. Complex services include membership, task claims, RSVP, expense payment mutations, publishing, media finalization and wedding deletion. No generic framework around Mongoose models is necessary.

## 5. Identity, access and workspace isolation

### 5.1 Authentication design

Auth.js Credentials + JWT is the approved choice. Credentials does not automatically manage password registration or persistence, and requires the JWT session strategy [R2]. Use our own Mongoose `User` and `AuthToken` models; **no Auth.js database adapter, accounts collection or database session collection is required for credentials-only login**. This is the recommended implementation of the approved stack, not a switch to another auth library.

- Normalize email consistently; enforce a unique indexed normalized address. Preserve user-friendly original display address where needed. Never trim or normalize passwords silently. Enforce a bounded password length and strong minimum, permit password managers/paste.
- Use Argon2id with independently salted hashes; select an audited Node-compatible package and calibrate memory/time on Vercel. Proposed baseline OWASP parameters: 19 MiB, 2 iterations, parallelism 1 or stronger if feasible [R3]. Hash only on server, never return the hash. Rate-limit before expensive verification.
- `authorize` verifies input, user status, verified email and password. Return minimal user id/display fields. Generic login errors prevent account enumeration; reset/registration responses are similarly generic.
- JWT session held in secure HttpOnly, SameSite cookies over HTTPS. Use Auth.js CSRF mechanisms for auth flows. Set explicit session lifetimes (proposed 7 days maximum, shorter if security review warrants). No JWT in localStorage. Secrets only in server environment.
- JWT contains user id and session version, not authoritative wedding permissions. Re-read current user and `sessionVersion` and membership for protected reads/writes. Increment version on password reset/change or account suspension; removed managers lose tenant access immediately. Ordinary sign-out clears current cookie.
- Registration creates unverified user plus expiring email token; verification/reset tokens are random, single-use, purpose-bound and stored hashed. Use atomic consumption plus account update in transaction. Password reset invalidates prior tokens and increments session version. The email queue must not send expired tokens. Generate auth links close to dispatch; do not force password-reset requests to wait until tomorrow if already stale—surface generic retry guidance. Reserve email capacity for security-critical operations.
- Personal profiles and profile media survive wedding deletion. Account deletion is distinct: manager account deletion releases tasks; admin with active wedding must resolve workspace before deleting account (PRD proposed default; no hidden ownership transfer).

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js
    participant D as MongoDB
    participant E as Email queue/provider
    B->>N: Register name and email
    N->>D: Create user and verification intent
    N->>E: Queue verification
    E-->>B: Verification link when sent
    B->>N: Confirm verification token and choose password
    N->>D: Consume token, set password hash and mark verified atomically
    B->>N: Auth.js credentials sign-in
    N->>D: Read user and verify hash
    N-->>B: Secure session cookie
    B->>N: Protected workspace request
    N->>D: Check live user, session version and membership
    N-->>B: Scoped result or access denied
```

Verification/reset link visits must not silently change state solely from an email scanner GET: show a confirmation or reset form, then consume on POST. Avoid open redirects. A queued security email accepted by provider is not proof of delivery.

### 5.2 Fixed permission matrix

| Capability | Admin | Manager | Invited guest | Public |
|---|:---:|:---:|:---:|:---:|
| Create workspace, invite partner, edit wedding profile | ✓ | — | — | — |
| Invite/revoke/remove managers | ✓ | — | — | — |
| Dashboard, all tasks and manager contributions | ✓ | ✓ | — | — |
| Manage events, guests, expenses, vendors | ✓ | ✓ | — | — |
| Create/edit/delete tasks, claim for self | ✓ | ✓ | — | — |
| Release/complete own claimed task | ✓ | ✓ | — | — |
| Override abandoned claims or completion | ✓ | — | — | — |
| Send invitations, view and correct RSVP | ✓ | ✓ | — | — |
| Submit guest RSVP once | — | — | own link | — |
| Edit/publish/unpublish/delete website | ✓ | — | — | — |
| View published website | ✓ | ✓ | ✓ | ✓ |
| Upload and access authorized gallery | ✓ | ✓ | own link | — |
| Approve/reject photos, manage ordinary albums/photos | ✓ | ✓ | — | — |
| Select approved public photos | ✓ | — | — | — |
| View explicitly published photos | ✓ | ✓ | ✓ | ✓ |
| Delete entire gallery or workspace | ✓ | — | — | — |
| Export wedding records | ✓ | ✓ | — | — |

Managers can access sensitive expense and guest records by approved design. Guests are not account roles. Do not expose guest data via public site. Never accept `role`, `weddingId`, `ownerId`, payment totals or moderation status from untrusted bodies as authorization.

### 5.3 Membership constraints and revocation

- Create workspace + creator admin membership transactionally. A unique `memberships.userId` index enforces one current membership per account, regardless of role. Store only current memberships; history lives in wedding activity logs until expiry.
- Admin slot 1 or 2 with partial unique `(weddingId, adminSlot)` on admin memberships plus validation ensures two-admin maximum. Either admin has equal rights; neither slot grants more power. Invite second partner only into open slot, prevent duplicate invites being accepted beyond capacity.
- Partner/manager acceptance checks verified target email where bound, token purpose, status, expiry, available membership, active wedding and authorized issuer. Open manager links may be redeemed by one verified account if not email-bound, with clear admin warning. Consume the invitation and create membership in one transaction. Duplicate-key/transaction conflicts produce 409.
- Delete membership and release unfinished claims on manager removal. Preserve completed task contribution labels/history as wedding-scoped data. Prevent race with manager actions: critical writes use a live membership fence as described in §9; no stale role claims authorize a write.
- Expired/deleting wedding remains inaccessible while membership cleanup proceeds. New joining is allowed after removal/cleanup of prior membership. This is a conservative technical default; no new active wedding is permitted while unresolved prior membership exists.

### 5.4 Guest and public access

Generate at least 256-bit cryptographically random guest tokens. Persist SHA-256 digest for lookup and an authenticated-encrypted recoverable copy (separate server secret/key version) only where required for the approved copy/resend of the same link. A hash alone cannot support recovering the existing link. Never store plaintext tokens or full invitation URLs in logs, jobs or analytics; decrypt only for authorized link copy/send. Rotate/revoke links without resetting already-submitted RSVP. Workspace invitation resend may rotate its token and invalidate previous links. Delete encrypted material with wedding records; protect key rotation and scope.

Guest token route checks invitation, guest, wedding and expiration; exchange for a short-lived secure, scoped guest cookie and redirect to a clean URL where practical. Check live token/version on every request, not just exchange. Use no-referrer and no-store headers, no third-party scripts on guest-token pages, redact request paths in logging where configurable, test unavoidable hosting logs and prefer fragment-to-POST token exchange if path redaction is unavailable (implementation detail). Shared links are bearer credentials: a forwarded link confers its limited rights. Clearly tell hosts and guests not to share personalized links publicly.

Public routes query only published, active website DTOs, all non-cancelled public event fields and explicitly selected approved photos. No guest identity, RSVP, internal notes, manager or financial fields. Public schedule and location disclosure warning required before publish. Use no-store/dynamic authorization for expiring pages, and avoid indexing by default as a privacy precaution (still public). Previously downloaded copies cannot be recalled.

## 6. Database architecture

### 6.1 Mongoose usage and data invariants

All business persistence uses Mongoose schemas and models. Mongoose internally uses the MongoDB Node driver. Define typed schemas, `timestamps`, strict field allowlists, enums, required fields, bounded arrays and explicit indexes. Use Zod for input validation; Mongoose validation is a second guard, not a substitute for authorization or cross-document rules. MongoDB unique indexes, transactions, atomic update predicates and optional native collection schema validation provide database-side guarantees. `unique: true` declares an index, not a Mongoose validator. Use `runValidators: true` for query updates where supported; update validation has limitations, so services enforce cross-field and concurrency invariants. Avoid raw client-provided query operators. Use `.lean()` and projections for read-heavy endpoints. Never expose full documents, including credentials.

Use Mongoose connection transactions for related DB changes; pass the session to every participating operation, keep transactions short, retry transient conflicts within limits. Atlas Free is a replica-set offering; test supported transaction behavior and connection limits on the actual cluster [R4]. Create indexes via controlled scripts and verify them before serving traffic; do not rely on production auto-index creation on every cold start.

### 6.2 Logical collections

All wedding-scoped collections include `weddingId`, timestamps and appropriate creator/updater ids where needed. The following is the logical data model; full field constraints and exact indexes will be defined in detailed database design.

| Collection / Mongoose model | Main fields | Key rules |
|---|---|---|
| `users` / User | emailNormalized, name, passwordHash, verifiedAt, sessionVersion, phone?, profileAssetId?, status | Global; unique email, passwordHash excluded by default |
| `authTokens` / AuthToken | userId, purpose, tokenHash, expiresAt, consumedAt | Global; unique hash; TTL for token cleanup only |
| `weddings` / Wedding | title, bride/groom info, primaryDate, timezone, city, coverAssetId, status, expiresAt, lifecycleVersion, writeFence, mediaUsedBytes, mediaReservedBytes | Workspace root; expiration source, global media quota |
| `memberships` / Membership | weddingId, userId, role, adminSlot?, joinedAt, fenceVersion | Unique userId; max two admin slots |
| `workspaceInvitations` / WorkspaceInvitation | weddingId, targetEmail?, purpose, tokenHash, issuedBy, expiresAt, revokedAt, consumedAt | Single-use; bound to purpose and optionally recipient |
| `events` / Event | weddingId, type/name, startAt, endAt?, timezone/date, venue, address, mapsUrl, dressCode, description, coverAssetId, cancelledAt | Optional end; valid time range; derived display status |
| `tasks` / Task | weddingId, title, description, eventId?, priority, dueAt?, status, claimedBy?, claimedAt?, completedAt?, creator, subtasks[], templateKey? | One owner; embedded bounded subtasks |
| `expenses` / Expense | weddingId, title, category, eventId?, vendorId?, amountPaise, paidPaise, expenseDate, dueAt?, payments[], notes, receiptAssetId?, revision | Embedded bounded payment records with unique ids; totals consistent |
| `guests` / Guest | weddingId, name, contactName?, email?, phone?, side, category, invitedCount, eventIds[], notes | One individual or household record; not a user |
| `guestInvitations` / GuestInvitation | weddingId, guestId, tokenHash, tokenCiphertext, tokenVersion, invitedEventIds[], invitedCountSnapshot, rsvpState, responses[], invitationRevision, submittedAt, revokedAt, emailState | One logical invitation per guest; one submission, per-event responses |
| `vendors` / Vendor | weddingId, source, providerPlaceId?, userEnteredDetails, category, eventIds[], quotePaise?, status, notes, documentAssetIds[] | Provider licensing; payments derived from expenses |
| `websites` / Website | weddingId, slug, themeId, title, coupleIntro, story?, publicContact?, imageAssetIds[], publicPhotoIds[], publishedAt, status | Unique slug and wedding; public projection |
| `albums` / Album | weddingId, name, eventId?, kind | One automatic album per event; custom albums allowed |
| `photos` / Photo | weddingId, albumId, mediaAssetId, thumbnailAssetId?, uploaderType, uploaderId, moderationStatus, reviewedBy?, reviewedAt? | Pending/approved/rejected; public selection separate |
| `mediaAssets` / MediaAsset | weddingId? or ownerUserId, purpose, storageKey, bytes, contentType, status, reservedBytes, reservationExpiresAt, checksum?, uploadVersion | Exactly one scope; tracks every object including staging and derivatives |
| `notifications` / Notification | weddingId?, recipientUserId, type, resourceRef, readAt, dedupeKey | Minimal payload; wedding notices removed with workspace |
| `jobs` / Job | weddingId?, type, payloadRef, state, priority, runAt, attempts, leaseUntil, leaseToken, dedupeKey, lastErrorCode | Durable scheduling/outbox; no raw secret URLs |
| `activityLogs` / ActivityLog | weddingId, actorId/type, action, resourceId, safeChangeSummary, createdAt | Wedding activity only, not analytics |
| `usageCounters` / UsageCounter | scope, metric, window, count, expiresAt | Atomic quota/rate limits; no behavioral tracking; TTL for expired counters |
| `idempotencyKeys` / IdempotencyKey | scope, keyHash, requestDigest, resultRef, state, expiresAt | Critical mutation replay control; bounded retention |
| `deletionRecords` / DeletionRecord | weddingId, stage, retryCursor, status, deletionRequestedAt, completedAt? | Minimal cleanup checkpoint; remove after successful cleanup or retain opaque tombstone only for backup window |

No collection for product analytics, permanent archives, independent vendor payments or guest accounts. Avoid separate `sessions`/`accounts` collections for Credentials + JWT. All photos, receipts, covers and profile images use object storage; MongoDB stores metadata, not file bytes. Bound profile uploads separately at user/global level; 250 MB wedding quota includes all wedding media, not global account media.

```mermaid
erDiagram
    USER ||--o| MEMBERSHIP : joins
    WEDDING ||--o{ MEMBERSHIP : contains
    WEDDING ||--o{ EVENT : schedules
    WEDDING ||--o{ WORKSPACE_INVITATION : issues
    WEDDING ||--o{ TASK : contains
    EVENT o|--o{ TASK : relates
    WEDDING ||--o{ EXPENSE : records
    VENDOR o|--o{ EXPENSE : relates
    EVENT o|--o{ EXPENSE : relates
    EXPENSE ||--o{ PAYMENT_EMBEDDED : embeds
    WEDDING ||--o{ GUEST : contains
    GUEST ||--o| GUEST_INVITATION : receives
    GUEST_INVITATION ||--o{ RSVP_EMBEDDED : embeds
    WEDDING ||--o{ VENDOR : shortlists
    WEDDING ||--o| WEBSITE : publishes
    WEDDING ||--o{ ALBUM : contains
    EVENT o|--o{ ALBUM : relates
    ALBUM ||--o{ PHOTO : contains
    PHOTO ||--|| MEDIA_ASSET : references
    WEDDING ||--o{ MEDIA_ASSET : owns
    USER o|--o{ MEDIA_ASSET : owns_profile_media
    WEDDING ||--o{ JOB : schedules
    WEDDING ||--o{ NOTIFICATION : generates
    WEDDING ||--o{ ACTIVITY_LOG : records
```

Diagram is logical, not a relational schema; event IDs also appear in guest/vendor arrays. `PAYMENT_EMBEDDED` and `RSVP_EMBEDDED` are subdocuments, not collections.

### 6.3 Index plan (initial)

| Collection | Index / purpose |
|---|---|
| users | unique `{emailNormalized:1}` |
| authTokens | unique `{tokenHash:1}`; TTL `{expiresAt:1}` |
| weddings | `{status:1, expiresAt:1}` for cleanup scans |
| memberships | unique `{userId:1}`; `{weddingId:1,role:1}`; partial unique `{weddingId:1,adminSlot:1}` for ADMIN |
| workspaceInvitations | unique `{tokenHash:1}`; `{weddingId:1,purpose:1,expiresAt:1}` |
| events | `{weddingId:1,startAt:1}` |
| tasks | `{weddingId:1,status:1,dueAt:1}`; `{weddingId:1,claimedBy:1,status:1}`; `{weddingId:1,eventId:1}`; optional template dedupe key |
| expenses | `{weddingId:1,expenseDate:-1}`; `{weddingId:1,vendorId:1}`; `{weddingId:1,eventId:1}` |
| guests | `{weddingId:1,nameNormalized:1,_id:1}`; `{weddingId:1,eventIds:1}`; optional normalized contact indexes (not unique) |
| guestInvitations | unique `{weddingId:1,guestId:1}`; unique `{tokenHash:1}`; `{weddingId:1,rsvpState:1}` |
| vendors | `{weddingId:1,status:1}`; partial unique `{weddingId:1,source:1,providerPlaceId:1}` where place ID exists |
| websites | unique `{slug:1}`; unique `{weddingId:1}` |
| albums | `{weddingId:1}`; partial unique `{weddingId:1,eventId:1}` for automatic albums |
| photos | `{weddingId:1,albumId:1,moderationStatus:1,createdAt:-1}`; `{weddingId:1,moderationStatus:1}` |
| mediaAssets | unique `{storageKey:1}`; `{weddingId:1,status:1}`; `{status:1,reservationExpiresAt:1}`; `{ownerUserId:1}` |
| notifications | `{recipientUserId:1,weddingId:1,readAt:1,createdAt:-1}`; `{weddingId:1}` for cleanup |
| jobs | `{state:1,runAt:1,priority:-1}`; `{state:1,leaseUntil:1}`; unique dedupe key; `{weddingId:1}` |
| activityLogs | `{weddingId:1,createdAt:-1}` |
| usageCounters | unique `{scope:1,metric:1,window:1}`; TTL expiry |
| idempotencyKeys | unique `{scope:1,keyHash:1}`; TTL expiry; tenant cleanup index |
| deletionRecords | unique `{weddingId:1}`; `{status:1}` |

Ensure every wedding-scoped collection has an index supporting deletion by weddingId, including invitations, counters and notifications. Review index selectivity with real `explain()` plans; prune redundant indexes to conserve Atlas free storage. TTL is delayed background cleanup and is not a security check or a cascading delete. Never TTL-delete the wedding root or object metadata before external cleanup. For pending invites, expiry is checked in application; keep status visible until explicit cleanup per product requirements.

### 6.4 Data representation

- IDs: MongoDB ObjectIds; validated strings in API DTOs. Tenant filters are mandatory on all private child lookups and cross-references.
- Time: UTC instants for schedules, deadlines, jobs; store IANA timezone (default Asia/Kolkata) and date-only fields as calendar dates where no instant is intended. Render Indian local date/time. Final event expiry uses wedding-local time.
- Money: non-negative integer paise within safe integer bounds (proposed capped input); no floating-point rupee math. `paidPaise` derived and updated atomically with payments; outstanding = amount − paid. Validate maximum safe sums for aggregations.
- Arrays: bounded payments, subtasks, event IDs and RSVP answers. Separate large lists of guests/photos/tasks. No entire wedding as a single document. Define practical maximums in detailed schema design.
- Guest/event changes: guest record is contact/household source; invitation snapshot is authoritative for sent invitation and responses. Sync invite revisions transactionally when invited count/event set changes; never silently invalidate submitted responses or reset one-time lock. Changes after submission follow §9.3. Cancelled event responses excluded from active totals; preserve history until deletion.
- Custom categories: initially store normalized label strings with predefined constants plus user-entered values; distinct available categories from scoped records, no separate taxonomy service. Store asset refs, not signed URLs.

## 7. REST API and frontend contracts

### 7.1 API conventions

Base path `/api/v1`. Auth.js retains its conventional `/api/auth/*` endpoints. Internal jobs use `/api/internal/jobs/process`; no public job administration. Private resource paths include the wedding ID explicitly. Resolve membership server-side; a valid ObjectId in the path conveys no access. Public and guest APIs have distinct routes and DTOs.

| Convention | Design |
|---|---|
| GET | Read-only; no mutation on link previews, crawlers or email scanners |
| POST | Create resources or perform domain actions such as claim, release, approve, submit |
| PATCH | Partial edit with allowlisted fields; revision checks on conflicting edits |
| DELETE | Remove a resource; confirm destructive actions in UI; workspace cleanup returns 202 |
| Pagination | Cursor or bounded page-based pagination (initial default 25, max 100), deterministic sort with `_id` tie-break |
| Filtering | Explicit supported values; no raw regex/operators from request; bounded search text |
| Date and money | ISO 8601 UTC for instants; integer paise for monetary API values |
| Mutation retries | Idempotency key on important create/payment/import/upload operations; natural conditional state on claim and RSVP |
| Response caching | Private/guest/public expiring content `no-store`; cache only safe static assets initially |

Illustrative response contracts:

```json
{
  "data": { "id": "507f1f77bcf86cd799439011", "status": "IN_PROGRESS" },
  "meta": { "requestId": "req_example" }
}
```

```json
{
  "error": { "code": "TASK_ALREADY_CLAIMED", "message": "This task has already been claimed." },
  "meta": { "requestId": "req_example" }
}
```

| HTTP status | Meaning |
|---|---|
| 200/201/204 | Successful read/update, creation or no-body removal |
| 202 | Durable asynchronous operation accepted (queued email, deletion, bulk processing) |
| 400 | Malformed request or ID |
| 401 | Missing/invalid user authentication |
| 403 | Valid identity but insufficient role or forbidden action within own workspace |
| 404 | Missing or outside authorized scope; invalid public/guest resource |
| 409 | Already claimed/submitted, membership conflict, stale revision or idempotency mismatch |
| 410 | Known expired/revoked link or workspace only where disclosure is safe |
| 413/415 | Payload too large / unsupported file format |
| 422 | Invalid business input or field-level validation failure |
| 429 | Rate limit or usage quota reached; Retry-After where meaningful |
| 503 | Provider temporarily unavailable or feature disabled by cost gate |
| 500 | Unhandled failure with safe user-facing message; no stack traces |

### 7.2 Proposed endpoint map

`W` below means `/api/v1/weddings/{weddingId}`. `member` means Admin or Manager. This is an implementation-level starting map, not the final OpenAPI contract. Collection reads and edits are scoped even when a child ID is globally unique.

| Module | Methods and resource paths | Access |
|---|---|---|
| 01 Auth | `POST /api/v1/auth/register`, `/verify`, `/resend-verification`, `/forgot-password`, `/reset-password`; Auth.js sign-in/out | Public or auth as appropriate |
| 01 Profile | `GET/PATCH/DELETE /api/v1/users/me`; `POST /api/v1/users/me/password`; profile media authorization | Signed-in user |
| 02 Workspace | `POST /api/v1/weddings`; `GET/PATCH/DELETE W`; `POST W/partner-invitations`; resend/revoke actions | Create only eligible couple; edit/delete admin; read member |
| 02/04 Join | `GET /api/v1/workspace-invitations/preview` (secure token context); `POST /api/v1/workspace-invitations/accept` | Invite holder + verified user for acceptance |
| 03 Dashboard | `GET W/dashboard`, `GET W/activity` | Member |
| 04 Managers | `GET W/managers`; `POST W/manager-invitations`; `POST W/manager-invitations/{id}/resend`; `DELETE W/manager-invitations/{id}`; `DELETE W/managers/{id}` | Reads member; mutations admin |
| 05 Events | `GET/POST W/events`; `GET/PATCH/DELETE W/events/{id}`; `POST W/events/{id}/cancel` | Member |
| 06 Tasks | `GET/POST W/tasks`; `PATCH/DELETE W/tasks/{id}`; `POST W/tasks/{id}/claim`, `/release`, `/complete`, `/reopen`; `POST W/tasks/import-checklist` | Member plus task ownership checks |
| 07 Expenses | `GET/POST W/expenses`; `PATCH/DELETE W/expenses/{id}`; `POST W/expenses/{id}/payments`; `PATCH/DELETE W/expenses/{id}/payments/{paymentId}` | Member |
| 08 Guests | `GET/POST W/guests`; `PATCH/DELETE W/guests/{id}`; `POST W/guests/import`; `GET W/guests/import-template`; bounded bulk actions | Member |
| 09 Invitations | `POST W/invitations`; `GET W/invitations`; `POST W/invitations/{id}/copy-link`, `/send`, `/resend`, `/revoke`, `/remind`, `/correct-rsvp`; `POST W/invitations/bulk-send` | Member |
| 09 Guest | `POST /api/v1/guest/exchange`; `GET /api/v1/guest/invitation`; `POST /api/v1/guest/rsvp` | Valid guest token/session; one submission |
| 10 Notifications | `GET /api/v1/notifications`; `PATCH /api/v1/notifications/{id}`; `POST /api/v1/notifications/read-all`; email status on invitations | Recipient with live membership for wedding notices |
| 11 Vendors | `POST W/vendors/search`; `GET W/vendors/place-details` with validated provider ID; `GET/POST W/vendors`; `PATCH/DELETE W/vendors/{id}` | Member; search conditional on quota/gate |
| 12 Website | `GET/PATCH/DELETE W/website`; `POST W/website/publish`, `/unpublish`; admin preview | Admin |
| 12 Public | `GET /api/v1/public/weddings/{slug}` or guarded server render at `/w/{slug}` | Anonymous, published/unexpired only |
| 13 Gallery | `GET/POST W/gallery/albums`; `PATCH/DELETE W/gallery/albums/{id}`; `POST W/gallery/uploads/authorize`, `/finalize`; `GET W/gallery/photos`; `POST W/gallery/photos/{id}/approve`, `/reject`, `/publish`, `/unpublish`; photo download/delete | Member; public selection and entire-gallery deletion admin |
| 13 Guest media | `GET /api/v1/guest/gallery`; `POST /api/v1/guest/uploads/authorize`, `/finalize`; `POST /api/v1/guest/photos/{id}/download-url` | Valid guest context, approved or own pending as applicable |
| 14 Exports | `GET W/exports/{guests|tasks|expenses}`; authorized photo manifest or bounded ZIP flow | Member |
| 14 Lifecycle | `GET W/lifecycle`; `DELETE W`; `DELETE W/gallery`; `DELETE W/website` | Read member; destructive admin |
| Internal | `POST /api/internal/jobs/process` | Scheduler service secret only |

The endpoint map deliberately excludes online payments, manual task assignment, manager custom permissions, user analytics and guest account APIs. State-changing URLs use POST or other mutation verbs, not GET. Guest cookie exchange can accept the invitation token from an explicit POST to avoid putting tokens in API paths; return minimal data and rotate context on invitation revocation.

### 7.3 Frontend strategy

- App Router route groups organize marketing/auth/dashboard. Protected layouts check session for navigation convenience, but each API/server read performs its own authorization. Public wedding route selects the approved React theme using `themeId`; draft preview is private. Guest portal is separate, mobile-first and does not require login.
- Server Components for initial views and public rendering; Client Components for task board, forms, guest import, filters, maps, image compression and upload state. Hydrate or seed TanStack Query where useful; avoid fetching the same data twice on mount. Clear queries on logout, wedding change or guest-context change. Never mix public and private cache keys.
- Suggested query keys: `['wedding', id, 'tasks', filters]`, `['wedding', id, 'dashboard']`, `['wedding', id, 'expenses']`. Mutations invalidate related resources, including dashboard and vendor totals. Avoid optimistic claims or RSVP submission until server success; conflict prompts refetch. Poll only relevant visible views at 20–30 seconds, pause on hidden tabs, back off on errors. No WebSockets.
- Tailwind/shadcn for mobile/tablet/desktop, semantic forms, keyboard focus, readable contrast, usable touch targets and clear loading/error/empty states. React Hook Form + Zod client validation complements server validation. Zustand is optional for genuine cross-component UI state only, not authoritative records.

## 8. Module-level design and PRD traceability

All 14 modules remain in scope. The PRD is authoritative for detailed functional requirements; the following maps each group to implementation components and acceptance checks without repeating every FR verbatim.

| Module / PRD coverage | Implementation responsibilities | Primary verification |
|---|---|---|
| 01 · FR-01.01–04 | Auth.js Credentials, User/AuthToken models, registration/verification/reset, profile updates, account deletion guards | AC-01.01–02: verified sign-in, recovery, unauthorized access denied |
| 02 · FR-02.01–05 | Wedding, Membership, partner invitations, optional onboarding steps, unique active membership, primary countdown | AC-02.01–02: equal admins, third admin/duplicate prevented |
| 03 · FR-03.01–05 | Indexed aggregation of tasks/events/guest counts/RSVP/expense/vendor/media/manager records, recent activities, quick links | AC-03.01–02: correct updates and empty state |
| 04 · FR-04.01–04 | Fixed manager role, invite acceptance, list/contribution counts, removal with task release | AC-04.01–02: one-time joins, immediate revocation |
| 05 · FR-05.01–05 | Custom/predefined events, schedule validation, calendar/timeline, linked detail summaries, cancellation and expiry recalculation | AC-05.01–02: public/invited schedules, rescheduling |
| 06 · FR-06.01–05 | Mongoose Task model, atomic claiming, owner/admin actions, checklist template import and dedupe | AC-06.01–02: one winner and correct transitions |
| 07 · FR-07.01–05 | Expense/payment subdocuments, integer paise, CRUD, optional receipt, scoped summaries and export | AC-07.01–02: installment math and CSV |
| 08 · FR-08.01–05 | Guest household model, invited event references, CSV validation, duplicate suggestions, contact optional, event stats | AC-08.01–02: no-email guests and headcounts |
| 09 · FR-09.01–05 | Secure invitation tokens, preview/share/queue, event-wise final RSVP, manual corrections and audit | AC-09.01–02: guest scoping and duplicate protection |
| 10 · FR-10.01–04 | Brevo adapter, durable jobs, quota priorities, notification inbox and status | AC-10.01–02: queue/resume, no stale sends |
| 11 · FR-11.01–05 | Places adapter, map/list, manual vendor records, booking status and derived payments | AC-11.01–02: live search and safe fallback |
| 12 · FR-12.01–04 | Website model, 3 themes, admin-only draft/publish, public projection, live event changes | AC-12.01–02: publication and no private data |
| 13 · FR-13.01–05 | Albums, signed upload sessions, quota reservations, media validation, moderation and bounded downloads | AC-13.01–02: pending privacy and capacity blocking |
| 14 · FR-14.01–05 | Expiry, reminders, export, deletion state machine, retry/verification, user account retention | AC-14.01–02: rescheduling, expiry and cleanup |

### 8.1 Dashboard aggregation

Derive counts from indexed source queries rather than writing a separate analytics database. Parallelize independent read queries within connection limits. Compute progress = completed tasks / eligible task count (display zero/empty state for no tasks). Count household records separately from invited people; pending vs submitted invitations separately from event responses. Event-specific headcount sums attending member counts for non-cancelled events; never sum all event counts as unique people. Expense total/paid/outstanding come from expenses; vendor payment summary filters expenses by vendor. Gallery count includes pending moderation; overdue tasks exclude completed. Return a compact DTO with `generatedAt`; multiple queries may observe slightly different moments, acceptable for informational dashboard. For a critical export or reconciliation use a consistent snapshot where feasible.

### 8.2 Import, export and linked-record changes

CSV imports are preview/validate/commit with bounded file size and rows (proposed 1 MB, 1,000 guest rows; verify function limits). Report per-row errors; flag potential duplicates without silently merging families. Validate invited event IDs against the same wedding. Use a per-import idempotency key and bounded batches with explicit success/failure counts. Checklist imports use versioned predefined templates and deterministic template keys to prevent accidental duplicates.

CSV exports for guests, tasks and expense/payment details use existing role checks, safe UTF-8 encoding and spreadsheet-formula neutralization for untrusted cells beginning with formula/control prefixes. Stream or split large exports within hosting limits. Confirm user downloads before expiration; local copies are not remotely deletable. Exclude credentials, hashes, invitation secrets and raw provider data from exports.

Event deletion/cancellation must preview linked records. Preserve expenses/tasks/vendor records and detach or flag references rather than silently cascade independent financial data. Cancelled events are removed from public and guest schedules and active RSVP totals, while historical records remain until workspace deletion. Update invitation revision and lifecycle version, and suppress obsolete email jobs. For a removed guest, revoke invitation access, remove RSVP from live counts and clean guest-scoped tokens; gallery media is wedding-owned, with removal/moderation handled by authorized members. Vendor deletion detaches expense references without altering financial totals.

## 9. Critical workflows and consistency

### 9.1 Transaction strategy and lifecycle fencing

Use MongoDB single-document conditional writes for simple transitions and short Mongoose transactions for multi-document invariants. In a serverless runtime, two requests may execute on different instances; in-memory locks are insufficient.

For strict revocation/deletion semantics, a live read alone is insufficient for an in-flight mutation racing with deletion. Proposed initial pattern: critical wedding mutations run in a short transaction that conditionally increments a root `writeFence` only while active/unexpired. For member mutations, also conditionally update a live membership fence after checking role; guest mutations check invitation token version/status and current guest/wedding. Removal and deletion change these same guarded documents, producing transaction conflicts or failed predicates; retry with fresh authorization. Apply the same protection to operations that create new wedding-scoped records, media finalization and queue creation. Keep the order root → membership/invitation → target consistent; no external calls inside. At initial scale this simple serialization is acceptable; benchmark root contention and refine if necessary. Reads perform live authorization; already in-flight responses may not be retractable. Signed media URLs are bounded separately.

### 9.2 Task self-claiming

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE: Create/import
    AVAILABLE --> IN_PROGRESS: Claim self
    IN_PROGRESS --> AVAILABLE: Owner/admin release
    IN_PROGRESS --> AVAILABLE: Owner removed
    IN_PROGRESS --> COMPLETED: Owner/admin complete
    COMPLETED --> AVAILABLE: Reopen
```

No `assignTo` operation. Never accept claimant ID from client. Task owner is the authenticated member who performs claim. Generic task edit cannot alter status/claim fields. Reopening returns task to Available (PRD proposed default); allow admin or prior owner with live membership, subject to detailed contract review. Completion retains contribution history. Deleting an active claimed task requires explicit confirmation and safe activity record.

Illustrative Mongoose claim (inside guarded transaction; authorization and error handling omitted here, not in implementation):

```ts
const task = await Task.findOneAndUpdate(
  { _id: taskId, weddingId, status: 'AVAILABLE', claimedBy: null },
  { $set: { status: 'IN_PROGRESS', claimedBy: actorId, claimedAt: now } },
  { new: true, runValidators: true, session }
);
if (!task) throw new ConflictError('TASK_ALREADY_CLAIMED');
```

```mermaid
sequenceDiagram
    participant A as Manager A
    participant B as Manager B
    participant API as Next.js
    participant DB as MongoDB
    par Concurrent claim
        A->>API: Claim task
        API->>DB: Guarded conditional update
    and
        B->>API: Claim same task
        API->>DB: Guarded conditional update
    end
    DB-->>API: One update succeeds, other fails/retries then sees claimed
    API-->>A: Example winner 200
    API-->>B: Example loser 409 and refresh
```

### 9.3 Guest RSVP and invitation revisions

```mermaid
sequenceDiagram
    participant G as Guest
    participant N as Next.js
    participant D as MongoDB
    G->>N: Open personalized link
    N->>D: Validate token, guest, invitation and expiry
    N-->>G: Only invited active events and attendee limit
    G->>N: Review then submit all event answers with revision
    N->>D: Conditional PENDING to SUBMITTED update in guarded transaction
    alt valid first submission
        D-->>N: Store responses, submittedAt and notification intent
        N-->>G: Locked confirmation
    else already submitted or schedule changed
        D-->>N: No update
        N-->>G: Existing confirmation or 409 refresh required
    end
```

Validate that each invited, non-cancelled event is answered exactly once, no extra IDs, attendee count 1..invited limit for acceptance and 0 for decline, and deadline not passed. Use invitation revision to catch schedule or count changes between form load and submit. If already submitted, a duplicate identical retry returns the stored result or clear already-submitted state; a different payload cannot overwrite. Admin/manager corrections use a separate route with validation, actor/time and reason (proposed audit detail). Resending/rotating link does not reset submission. A new event after submission requires manual member response; do not reopen guest lock. Removing/cancelling an invited event excludes it from active display and totals. Lowering invited count below an existing response requires correction first. RSVP state is distinct from per-event attendance and from email delivery state.

### 9.4 Installments and idempotency

Validate positive payment amount, safe integer, method/date/payer and remaining due amount; expense agreed amount may be zero but cannot fall below paid total. Use embedded payment IDs and revision-based conditional update or transaction to modify amount, payment list and paid total together. A new payment with same idempotency key and digest returns existing result; same key/different input gives 409. Store idempotency key and target update in the same transaction. If concurrent payments together exceed outstanding amount, only valid payments succeed. Recompute totals on edit/removal; no independent payment ledger in Vendor. Never call UPI/payment gateway.

Example ₹80,000 agreed = 8,000,000 paise; ₹20,000 + ₹30,000 paid = 5,000,000 paise; 3,000,000 paise outstanding. Category/event/vendor totals use these values and avoid double counting payments as expenses.

### 9.5 Public website publishing

Admin edits draft config and previews privately. Publish validates slug uniqueness, theme and public fields, prompts about public venues/times, then updates published state and activity record. Theme change preserves common data. Public rendering reads live non-cancelled events and explicitly public approved photos. Unpublish/delete stops new access immediately, with no long-lived static render or CDN cache. Do not expose private profile image by default; explicitly designated public website assets may be referenced. Public attendance disclaimer states only personalized invitations confer attendance access.

## 10. Email and notifications

### 10.1 Provider and delivery model

Brevo Free is the preferred candidate; docs list 300 daily emails, not per wedding [R5]. There is no purchased domain. Brevo may replace unauthenticated/free-domain sender addresses; delivery without domain ownership must be demonstrated [R6]. Keep provider details in thin `sendTransactionalEmail` integration. No SMTP credentials in frontend. Do not send invitations to guests lacking email; manual copy/share remains available.

Use a DB outbox/job created in the same transaction as significant application changes. A job stores type, reference, version, intended recipient or reference, `runAt`, priority and dedupe key; resolve latest valid state before sending. Encrypt any unavoidable sensitive job payload and remove it after completion. Authentication emails are top priority; expiration notices and security/account notices next; wedding reminders and bulk invitations lower. Suggested reserve 30 sends/day for critical messages (adjust based on usage); bulk admission checks remaining provider quota atomically. Count recipient sends, not just API requests. Do not reset counters by assumed local midnight; validate actual provider reset behavior and retry-after responses. Quota limited sends move to next eligible window; stale jobs suppressed.

```mermaid
flowchart LR
    E[Application change] --> O[Durable email intent]
    O --> Q[Job processor]
    Q --> V{Still valid and quota available?}
    V -->|Stale| X[Cancel]
    V -->|Quota exhausted| W[Reschedule]
    V -->|Yes| B[Brevo API]
    B -->|Accepted| S[Accepted status]
    B -->|Transient error| W
    B -->|Permanent error| F[Failed status]
```

Distinguish queued, sending, accepted-by-provider, delivered (only verified webhook), failed, suppressed, and unknown. An external email send cannot be guaranteed exactly-once solely by MongoDB; use provider idempotency if supported and tested. For ambiguous timeout after possible acceptance, reconcile provider message/events before retry; if not possible, mark unknown and avoid blindly sending duplicates. Retry transient errors with bounded exponential backoff; permanent failures are visible. Validate provider webhook authenticity using supported method before consuming events; optional webhook if feasible. Never let revoked/expired invitations send. Store request/job identifiers and safe error codes, not secret links or personal email content in logs.

### 10.2 In-app notifications and reminders

Store per-recipient notification records with unique dedupe keys derived from event/resource/version/recipient. Only current members can view wedding notifications; mark read/read-all scoped to caller. Relevant events include manager joins, task creation/completion/overdue, RSVP, upcoming ceremony, payment due, photo moderation, upcoming expiration. Task/payment deadlines and RSVP reminders are jobs or indexed scans with dedupe. Proposed defaults: reminder windows configurable in implementation, expiration fixed at 3 days and 24 hours. No extra notification channels (SMS/automated WhatsApp). Manual sharing may use system share/copy, not a third-party automated message API.

## 11. Media and gallery architecture

### 11.1 Storage choice and media states

Cloudflare R2 private storage is conditional on billing feasibility. Standard storage, separate production/development buckets or fully isolated credentials/prefixes. R2 supports S3-compatible presigned URLs [R7]. MongoDB stores asset metadata and reservation state, not media bytes. Browser uploads directly to storage to avoid Vercel's default 4.5 MB function payload limit [R8]; bounded server validation fetches individual small objects from storage, not a multi-file request.

Proposed media defaults (other than approved 250 MB and ~1920 px): maximum original input 10 MB, compressed image target 300–500 KB, JPEG/PNG/WebP, thumbnail ~50 KB, no original retention. Enforce a maximum compressed payload (proposed 1 MB/photo) after compression and a decoded pixel cap to prevent decompression bombs; actual compression quality and receipt/profile limits require tests. Strip EXIF/GPS and re-encode/verify trusted output; do not expose raw unvalidated bytes. Receipts/documents can initially use safe supported formats with small limits; PDF if supported must be downloaded as attachment with content validation, not inline active content. No executable or SVG uploads. Profile media quota is separate and bounded; wedding cover, event/website images, gallery, thumbnails and wedding receipts/documents count against wedding allowance.

```mermaid
stateDiagram-v2
    [*] --> RESERVED: Authorize upload
    RESERVED --> STAGED: Direct upload
    STAGED --> VALIDATING: Finalize requested
    VALIDATING --> READY: Validated immutable asset
    VALIDATING --> FAILED: Invalid content
    RESERVED --> EXPIRED: Timeout
    STAGED --> EXPIRED: Abandoned
    READY --> DELETING: Remove / expire
    FAILED --> DELETING
    EXPIRED --> DELETING
    DELETING --> [*]: Confirm object removal
```

Photo moderation is separate: `PENDING → APPROVED/REJECTED`; authorized uploader and moderators see pending, invited guests see approved only; admin public selection is an independent flag/association and must be removed if rejected/deleted. Guest album access is wedding guest-gallery access as approved; uploads associated with valid allowed album/event, no arbitrary cross-wedding asset refs.

### 11.2 Direct-upload sequence and quota

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js
    participant D as MongoDB
    participant R as Private R2
    B->>B: Validate and compress selected photo
    B->>N: Request authorization with expected bytes/type
    N->>D: Guard wedding and reserve bounded quota; record staging key
    N-->>B: Short-lived signed upload URL
    B->>R: PUT to unique staging object
    B->>N: Finalize with reservation ID
    N->>R: Inspect actual object and validate content
    N->>R: Write validated immutable final object and thumbnail
    N->>D: Guard again; commit actual bytes and pending photo
    N->>R: Remove staging object when safe
    N-->>B: Upload pending moderation
```

Reserve bytes atomically: `usedBytes + reservedBytes + requestedAllowance <= 250,000,000` (decimal MB convention). Include derivatives and temporary data in global headroom; account for staging separately and never promise exact 500 photos. Refuse authorization at limit; release capacity only after object deletion/confirmed absence. Include both wedding and global quotas/rate controls. Issue short-lived per-object URLs, bind signed headers/type/checksum/length where supported; verify with actual R2/browser behavior. A presigned PUT may be reusable until expiry and client-reported length is not trustworthy: design validation around actual sizes, never accept a client-controlled staging key, and do not rely on the URL as a hard provider-side quota. Validate bytes or stream with bounded reads; discard oversized/invalid uploads; use server-created final immutable key not writable by guest. Ensure temporary keys remain accounted for until upload URL expiry and post-expiry sweep, so a replay cannot recreate deleted staging data. If provider cannot enforce acceptable upload/cost abuse limits, restrict pilot or block activation pending a safe upload mechanism.

Finalize is idempotent using reservation status and unique asset/photo IDs. If wedding expires during processing, reject final commit, delete final/staged objects and reconcile reservation. Track all object keys before writes in durable metadata; orphan cleanup examines reservation state/prefix and retries. For partial external failure, do not claim upload success until final validated metadata commit. Configure CORS for allowed app origins, restrict credentials by bucket/purpose. Do not publish `r2.dev` public bucket links for private gallery.

### 11.3 Viewing, moderation, downloads and cleanup

Use scoped endpoint to issue short-lived signed GET URLs (proposed 1–5 minutes, never beyond wedding expiry); pending only uploader/moderators; approved invited guest; public only explicitly selected approved asset. Do not use long-lived Next.js image optimization cache for revocable media. Private thumbnails and public revocable assets have appropriate no-store/short cache semantics. Revoking invitation or unpublishing stops new URLs; already issued signed URLs can remain usable until expiry or object deletion, disclose this limitation. If instant revocation is required for a particular asset, use an authorization proxy within payload/transfer limits instead.

Bulk downloads: select/album manifest with bounded per-request pagination, download individual signed objects or client-side ZIP in small batches; do not build huge ZIPs in a Vercel function. Test mobile Safari/browser memory and provide individual/download-batch fallback. Preserve user-selected file names safely without path traversal. Gallery deletion admin-only; ordinary album/photo deletion by permitted members. Invalidate public selection and stop access immediately; schedule media cleanup and update quota only after confirmation. User deletion handles global profile assets separately.

## 12. Vendor discovery

Preferred: Google Places API (New) Text Search for arbitrary search such as DJ or decorators, Nearby Search for supported category filters, Place Details only on demand, Google Maps JavaScript API for interactive display. Provider selection is conditional, not yet a configured integration. Use browser geolocation only after user permission; fallback to chosen city/locality/wedding venue, and radius with clear distance semantics (straight-line, not travel distance). Results list and map stay in sync; filter by radius/distance and rating when available. Return actual provider results only; no fake vendors. Manual creation/shortlisting/booking is independent of provider availability.

```mermaid
flowchart LR
    U[Member search form] --> A[Authorized search route]
    A --> Q[Validate query and quota]
    Q --> P[Vendor discovery provider adapter]
    P --> G[Google Places preferred]
    P -.-> O[OSM alternative if approved]
    G --> D[Transient results DTO]
    O -.-> D
    D --> M[Map and list]
    M --> S[Shortlist permitted place ID and user notes]
    S --> DB[(MongoDB)]
```

Adapter contract: `searchNearby({ query, center, radius, filters, pageToken? })`, `getDetails(providerId)`. Keep one implemented provider initially. Only server calls paid search/detail APIs; browser map key restricted by origin/API, separate credentials per environment. Debounce and explicit search button; no unbounded autocomplete or per-keystroke provider call. Cap page size, max radius and detail calls. Use field masks to avoid expensive unnecessary fields. Ratings/phone fields may change billable SKU. Search, map loads, geocoding and details are independent cost categories [R9]. Count each upstream request before dispatch, including retries, enforce per-user/day and global per-SKU budgets; provider quotas and budget alerts supplement application counters (alerts alone do not stop billing). Browser map loads are not fully controlled by backend; restrict key and use actual provider quota/circuit breaker, otherwise do not enable. Default feature flag OFF until approved feasibility.

Provider policy: Google Place ID may be stored subject to terms; do not persist arbitrary business names, addresses, ratings, coordinates, reviews, photos or copied results unless explicitly permitted. Keep transient DTO only as allowed, provider attribution visible, use compatible map display, and separately maintain genuinely user-entered vendor records/quotations/notes [R10]. For a saved provider ID, rehydrate details on demand within quota or show user-entered label/placeholder and link where permitted. No scraping, external directory mirroring or automatic copy into manual fields. No persistent precise search-location history.

Fallback: assess OSM-derived provider + Leaflet/MapLibre, not unlimited community endpoints. Validate tile/geocoding/Overpass usage policies, licensing, attribution, production reliability and actual coverage in Indian cities [R11]. Manual vendor records remain available with clear outage/quota message; full integrated discovery is still required by PRD for release unless scope explicitly changed.

## 13. Background jobs

### 13.1 Trigger and persistent queue

Cloudflare Worker Cron Trigger every 5 minutes (`*/5 * * * *` in UTC), invokes protected Next.js `POST /api/internal/jobs/process` via HTTPS [R12]. Worker contains only URL, scheduler secret and timeout/error handling. Store secret in Cloudflare/Vercel server environment; use constant-time comparison or HMAC(timestamp, nonce, body) with bounded skew/replay protection. A forged request cannot enqueue arbitrary jobs. Do not use `node-cron` in serverless functions or expect work to continue after response. Job processor runs within function execution budget, returns summary counts; next scheduled call resumes. Trigger failure is recoverable by later runs. Verify actual free plan execution and Vercel function limits; no timing guarantee.

### 13.2 Job lifecycle and processing

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> RUNNING: Atomic lease claim
    RUNNING --> SUCCEEDED: Commit outcome
    RUNNING --> PENDING: Transient failure/backoff
    RUNNING --> PENDING: Lease expired and safe recovery
    RUNNING --> FAILED: Permanent failure or retry cap
    PENDING --> CANCELLED: Stale/revoked
    RUNNING --> CANCELLED: Revalidation fails
```

Claim due jobs with atomic `findOneAndUpdate`, filtering eligible state and `runAt <= now`, setting lease expiry, random lease token and increment attempt; sort by priority then run time. Recover expired leases carefully; use lease token in every completion/update to fence stale workers. Bound jobs per invocation and concurrency, renew lease if needed before expiry, do not start work near function deadline. Proposed initial batch ~20 jobs (adjust for time/memory). Durable idempotency keys, exponential backoff with jitter, safe error codes and capped retries for ordinary jobs; deletion retry remains recoverable indefinitely until verified complete (alert on repeated failures). Side effects may execute more than once after crash; design idempotent operations, particularly storage deletion, notifications and DB mutations; reconcile uncertain email sends as §10. Avoid holding DB transactions across provider calls.

| Job type | Schedule / dedupe / guard |
|---|---|
| Email send/retry | On event; unique type/resource/version/recipient; quota window, live resource validity |
| RSVP reminder | Member request/scheduled deadline; pending only; bounded repeat rate |
| Task/payment reminder | Deadline-driven; resource version and current status |
| Expiration reminder | `expiresAt - 3 days` and `-24h`; wedding lifecycle version + recipient + offset |
| Workspace deletion | Due scan plus durable deletion job; unique wedding deletion record; retryable stage |
| Media orphan cleanup | Indexed expired reservations and deletion states; wait for upload URL expiry/replay window |
| Token/counter cleanup | TTL for disposable records, explicit sweeps for stateful records |
| Queue retention cleanup | Remove completed stale job payloads; preserve dedupe records for necessary retry window |

Every run also performs a bounded scan of due weddings to recover missing job intents. Rescheduling an event increments lifecycle version; old reminder jobs fail revalidation. Do not rely on jobs for access enforcement. The only persistent background system is MongoDB; no Redis or always-running process. Basic operational monitoring records scheduler last success, overdue job counts and failed cleanup status, not product analytics.

## 14. Wedding expiration and deletion

### 14.1 Expiration clock

`expiresAt` is derived from the final scheduled non-cancelled event end time in wedding-local time plus seven calendar days. If end time is not supplied, use end of that date. If no active events exist, use end of the primary wedding date (PRD proposed default, carried forward). Use a tested timezone-aware utility, store the computed UTC instant. Date/time changes recompute the root expiration and lifecycle version in the same transaction and create new reminder intents. Do not allow an already-expired workspace to be reactivated by changing dates. An edit moving expiration into the past requires a clear confirmation because it can trigger immediate loss of access (proposed safeguard). At expiration, regardless of status or scheduler availability, every new private, guest, media and public request must check `now < expiresAt` and root not deleting. Display active/post-wedding/expiring labels derived from current schedule, not as a substitute for access checks.

Example: final event ends 14 February at 22:00 IST; expiry 21 February at 22:00 IST. Reminder due 18 February at 22:00 and 20 February at 22:00 IST. Actual email delivery is best-effort subject to quota/provider; in-app warnings and export availability remain visible before expiration. If event reschedules close to expiry, avoid sending obsolete reminders; show urgent warning if a planned reminder window has already passed.

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: Create wedding
    ACTIVE --> POST_WEDDING: Final event ends
    POST_WEDDING --> ACTIVE: Reschedule while still valid
    ACTIVE --> DELETING: Confirm early deletion or expiry
    POST_WEDDING --> DELETING: Confirm early deletion or expiry
    DELETING --> DELETING: Retry incomplete stage
    DELETING --> DELETED: Verified cleanup
    DELETED --> [*]
```

### 14.2 Manual deletion and resumable cascade

Either admin can request early deletion with explicit confirmation and recent authentication if feasible. No partner approval required. Warn that all wedding records and photos will be lost; prompt export beforehand. Transactionally fence new writes, set `DELETING`, record deletion operation, invalidate new access and enqueue partner notification intent. The notification may be sent after access is revoked; it must use a minimal account-scoped payload (no wedding data or secret link), survive wedding-job cleanup only until dispatched/expired, then be removed. Do not wait for email delivery to revoke access. If automatic expiration triggers, perform same cleanup without requiring confirmation. Marking deleting must race safely against event rescheduling and ongoing mutations using root lifecycle/write fence.

| Stage | Action / checkpoint |
|---|---|
| 1 · Fence | Check expiry or verified admin intent, mark deleting, prevent new records/claims/uploads/jobs. Durable deletion record with stage and cursor. |
| 2 · Revoke | Stop public website/guest/private access; invalidate invite contexts, block new signed URLs, clear any server caches; cancel stale email jobs. Root check is authoritative even before every child is removed. |
| 3 · Quiesce | Wait for outstanding upload grants/worker leases to expire or reconcile safely. Late staging uploads cannot become active; sweep them after signed URL expiration. |
| 4 · Media | Enumerate wedding-owned keys from asset records and wedding prefix (including staging, thumbnails, receipts, documents and orphan versions). Batch delete; retry transient failures. Do not delete manifest until confirmed absent. Account-owned profile media untouched. |
| 5 · Records | Batch-delete wedding-scoped data in all collections including activity, notifications, invitation tokens, asset metadata, quota/idempotency records and jobs. Remove memberships after tasks/claims are no longer usable; users remain. |
| 6 · Verify | Check no wedding child data or storage objects remain, stale grants cannot recreate media and jobs are terminal; retry partial failures. |
| 7 · Finalize | Remove root and cleanup state last. If backups exist, retain only opaque minimal deletion marker for defined backup retention, then purge. No archived wedding. |

```mermaid
sequenceDiagram
    participant S as Scheduler or admin
    participant N as Next.js
    participant D as MongoDB
    participant R as R2
    S->>N: Trigger due scan or confirmed deletion
    N->>D: Atomically fence wedding and persist deletion intent
    N-->>S: Accepted / access disabled
    loop Bounded cleanup invocations
        N->>D: Claim deletion job and load checkpoint
        N->>R: Remove recorded media and sweep prefix
        R-->>N: Result
        alt Media or database failure
            N->>D: Persist retry state
        else Current stage successful
            N->>D: Delete child batch and advance checkpoint
        end
    end
    N->>D: Verify all stages, remove root and cleanup state
```

### 14.3 Deletion guarantees and backup policy

| Data | Outcome |
|---|---|
| Wedding root, events, tasks, expenses, guests, RSVPs, vendors, website, albums, photos, media, activity and notifications | Deleted, not archived |
| Workspace/guest invites and tokens | Invalid immediately for new requests, then deleted |
| Memberships | Revoked immediately via root state; removed during cleanup |
| Personal account, auth credentials and account profile media | Retained unless separate account deletion |
| Pending wedding jobs, rate/idempotency records | Cancelled and deleted; minimal delivery/deletion checkpoints only as necessary |
| External copies and emails already received | Cannot be remotely recalled; disclose before sharing/export |
| Backups, provider logs and any provider-managed retention | Time-limited per verified policy; not accessible as active wedding data; no indefinite wedding backup |

Operational target: new access denied at expiry; cleanup starts on next successful ~5-minute scan; normal physical cleanup within 24 hours under provider availability. This is not guaranteed immediate physical erasure or an SLA. Previously issued signed GET URLs can last until expiry/object deletion; bound them to wedding expiration. No TTL cascade; a failed cleanup never restores access.

Backups are conditional. Atlas free-tier managed backup options may incur charges [R13]; do not enable automatically. Evaluate encrypted manual logical backups or a zero-cost alternative with a proposed maximum seven-day retention, private encrypted storage, separate credentials and tested restore. Restore only into an isolated environment, reapply deletion records and current expiration checks, purge all expired/deleted wedding data and corresponding media references before any restored service becomes reachable. Retain minimal opaque deletion identifiers independently of backups for at least their retention period, then remove them. Do not restore expired tokens/sessions; rotate credentials where necessary. If zero-cost secure backup/restore is not viable, document the limitation, rely on user exports and explicitly accept reduced recoverability before launch. Media backup duplication is not assumed. RPO/RTO remain uncommitted until a restore test; no guaranteed disaster recovery.

## 15. Security and privacy

### 15.1 Threat model and controls

| Threat | Controls / verification |
|---|---|
| Cross-wedding access / IDOR | Every private query uses actor membership and wedding scope; verify all linked IDs; negative tests for each role/resource |
| Privilege escalation | Role from live DB, fixed role matrix, reject mass assignment; manager cannot publish site/delete workspace/invite managers |
| Credential stuffing / reset abuse | Argon2id, rate limits by account and network signal, generic responses, expiring single-use tokens; reserve critical email quota |
| Session theft / stale roles | HTTPS, HttpOnly cookies, SameSite, sessionVersion, live account/membership checks, no tokens in localStorage |
| CSRF | Auth.js built-in auth protections; custom cookie-auth mutations validate allowed Origin/Host and CSRF strategy; no GET mutations |
| Token disclosure | Random tokens, hashed lookup, encrypted recoverable copy only where needed, no-referrer, no full URL logging, no third-party scripts on private link pages |
| NoSQL injection | Zod allowlist; no request-derived query operators or unbounded regex; validate ObjectIds; safe field projections |
| XSS / public website content | Treat input as plain text, React escaping, no arbitrary HTML; validate URLs and disallow unsafe schemes; CSP adapted to maps and storage |
| Unrestricted uploads / media leaks | Private buckets, signed grants, byte/content checks, immutable finalized keys, quota reservations, metadata stripping, moderation and scoped downloads |
| SSRF | Do not fetch arbitrary user-provided URLs server-side; restrict outbound fetch hosts and media object keys to configured provider endpoints |
| Duplicate claims / money/RSVP changes | Atomic predicates, transactions, revisions, idempotency and concurrency tests |
| Cost/availability abuse | Global/per-wedding/per-user quotas, bounded request bodies, retry caps, job leases, map/upload kill switches |
| CSV injection | Neutralize formula-leading cells; bounded import with validation |
| Cache leakage | Explicit no-store for personalized/expiring data; no shared private DTO cache; remove TanStack Query data on auth change |
| Scheduler spoofing / replay | Secret-protected POST, rate limit and optional HMAC/nonce; no arbitrary payload execution |
| Deletion bypass | Live expiry check, write fencing, cleanup checkpoints, orphan sweeps, restore filtering |
| Secret exposure | Server-only env, least-privilege credentials, `.env.example` placeholders, GitHub secret scanning and rotation procedure |

Suggested additional headers: CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy` appropriate to private pages (`no-referrer`), frame restrictions via CSP, and secure transport settings. Sanitize error messages and user-provided file names. Test CSP on Google Maps integration before enabling required origins. Explicitly distinguish public venue publication from invitation entitlement. No precise location tracking beyond consented vendor search request. No advertising trackers or product analytics.

### 15.2 Privacy and operational access

Collect only required account, guest and wedding information. Optional mobile/email, optional contact details, no guest travel/diet data. Explain public website visibility, shareable bearer links, guest upload moderation, compressed photo downloads, automatic seven-day expiration and provider/backup retention in privacy notice and terms. Warn users not to upload photos without necessary consent; offer an issue/report contact without building a platform admin dashboard. Honor separate account deletion with appropriate safeguards. Operational access restricted to developer with least privilege; no routine viewing of private wedding data. Use aggregate quota/error metrics for infrastructure only, not user adoption/behavior analytics. Review applicable privacy and provider requirements before public launch; this document is not a legal compliance determination.

## 16. Performance, capacity and costs

### 16.1 Capacity estimates and bottlenecks

The Atlas free cluster's storage/connection/throughput limits constrain scale. The official free cluster limits should be checked during provisioning; actual storage includes indexes and retained job/activity records [R4]. Illustrative structured-data estimate per wedding at maximum record counts: ~1,000 guests × 0.8 KB, 1,000 invitations × 2 KB, 300 tasks × 1 KB, 500 expenses × 2 KB, 500 photos/assets × ~2 KB combined, plus event/vendor/site/notification/job/activity overhead. This is several MB before indexes and account data; 10 weddings may fit but must be measured, especially with repeated reminders, historical logs and profile records that survive expiry. No binary photos in MongoDB. Use collection stats and connection monitoring; enforce bounded queues and retention. Do not assume free-tier capacity from estimates alone.

Media estimate: 500 × (400 KB compressed + 50 KB thumbnail) = 225 MB per wedding, leaving ~25 MB of the 250 MB allowance for other wedding media. Ten wedding quotas = 2.5 GB logical live storage, excluding profile media, staging, temporary processing and any backups. R2 Standard includes monthly allowances for storage and operation classes, not an unlimited free service [R14]. Reads/downloads and presigned abuse can consume operations even below byte quota. Budget all operations and temporary storage, not just stored bytes. Download bandwidth and Vercel proxying are separate concerns.

Email estimate: 300 sends/day account-wide with 30 reserved for critical operations leaves 270 bulk sends/day. For 1,000 unique email invitations, minimum four daily quota windows; for 10,000 across ten weddings, at least 38 windows, before reminders/retries and provider restrictions. Household groups and manual sharing reduce sends. Therefore support for ten active weddings does not imply instant email delivery to ten full guest lists. Warn couples before bulk sends; display queue status; use fair scheduling between weddings and prioritize auth/expiry notifications. Validate pilot workload, not just total invited people.

Scheduler: every 5 minutes is 288 triggers/day (~8,640 per 30 days); jobs are batched. Polling: 50 simultaneous visible clients at 25 s ≈ 2 requests/s for one polled query per client, or ~7,200 requests per hour; multiple polling endpoints increase this. Poll only active relevant screens, coalesce dashboard data, prefer focus/mutation refetch; benchmark database and hosting quotas. Avoid repeated map loads/queries and image proxying. Start pilot below maximum and increase only after measurement.

### 16.2 Performance strategy

- Choose Vercel function region near Atlas region and primary users where supported; test latency. Reuse Mongoose connections; set pool and server selection timeouts consistent with function budget.
- Use indexed tenant filters, bounded projections, lean reads, stable pagination, aggregate summaries, avoid N+1 queries. No Redis by default.
- Limit response sizes, compress images at upload, lazy-load gallery thumbnails and maps; direct downloads. Dynamic private/public-expiring content prioritized over caching; static templates/assets may cache.
- Set provider timeouts; bounded concurrency and backoff. On slow provider, keep core planning usable. Return clear retry states instead of silently losing work.
- Run representative load tests on development cluster with synthetic data only. Record p50/p95 cold/warm latency, error rate, DB storage and connections, queue delay, media upload failure rate and deletion throughput. These operational measurements are not product analytics.

### 16.3 Infrastructure budget and activation status

| Component | Candidate | Target | Status / gate |
|---|---|---:|---|
| App hosting | Vercel Hobby | ₹0 | Verify non-commercial eligibility, quotas, runtime limits |
| Database DEV/PROD | Atlas Free, two projects | ₹0 | Verify cluster provisioning and capacity |
| Auth, framework, Mongoose, UI | Open-source libraries | ₹0 software cost | Compatibility and license check |
| Email | Brevo Free | ₹0 | Domainless sender and real delivery proof |
| Storage | R2 Standard | ₹0 within allowances | Subscription, operations and abuse/cost safeguards |
| Vendor discovery | Google Places and Maps | ₹0 target | Pay-as-you-go exposure; no activation until safe |
| Scheduler | Cloudflare Worker Free | ₹0 within limits | 5-minute invocation test |
| Version control/CI | GitHub/Vercel | ₹0 within allowances | Plan/CI minutes and secrets checks |
| Domain | Vercel subdomain | ₹0 | No purchase |
| Backups | Encrypted short-retention option | ₹0 target | Not chosen; secure restore test and no unexpected cost |

**Total target ₹0/month, not a guarantee.** Google/R2 can charge beyond included allowances; billing alerts alone are not hard caps. Evaluate each service individually before enabling billing. No automatic paid upgrades, no paid domain, no silently accepting cost or removing a PRD feature. If a required provider cannot satisfy cost/reliability/security constraints, escalate for an explicit owner decision. Keep integrations disabled or test-only until their gates pass.

## 17. Deployment and operations

```mermaid
flowchart TB
    DEV[Local Next.js developer environment] --> DEVDB[(Atlas DEV project)]
    DEV --> GH[GitHub repository]
    GH --> CI[GitHub Actions - lint types tests]
    CI --> PRE[Optional Vercel preview]
    PRE --> DEVDB
    CI --> PROD[Vercel production deployment]
    PROD --> PDB[(Atlas PROD project)]
    PROD --> MEDIA[Production storage/email/maps credentials]
    CRON[Cloudflare production cron] --> PROD
```

### 17.1 Environment separation

Use separate Atlas projects because Atlas permits one free cluster per project [R4]. Separate DEV/PROD users, URIs and least-privilege credentials. Preview uses test data and separate test integrations or mocks, never PROD database, live guest emails or production cleanup credentials. Disable preview scheduler by default. Test email dispatch to allowlisted addresses, maps via fixtures unless explicitly enabled and media in isolated buckets. Do not copy real guest data into development. Vercel Hobby is for personal/non-commercial use [R15]; verify use remains eligible if offered to others. No plan auto-upgrade. Choose region/configuration after tests. GitHub Actions lint/typecheck/unit tests, integration tests on isolated synthetic DB, critical E2E in controlled environment; branch protections if available; production deploy from main after passing checks. Rollback code via Vercel deployment, not by blindly restoring data; maintain backward-compatible schema/index changes during deploy.

### 17.2 Configuration inventory

| Variable (illustrative) | Purpose |
|---|---|
| `MONGODB_URI`, `MONGODB_DB` | Environment-specific Atlas connection |
| `AUTH_SECRET`, `APP_BASE_URL` | Auth.js session encryption/config and canonical email links |
| `INVITATION_ENCRYPTION_KEY`, `INVITATION_KEY_VERSION` | Recoverable invitation token encryption; not auth secret reuse |
| `BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_ENABLED` | Email provider and gate |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `MEDIA_ENABLED` | Private object storage and gate |
| `GOOGLE_PLACES_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_KEY`, `MAPS_ENABLED` | Separate server-only Places key and intentionally public restricted browser map key |
| `JOB_TRIGGER_SECRET`, `JOB_PROCESSOR_ENABLED` | Internal scheduler authorization |
| `WEDDING_MEDIA_QUOTA_BYTES`, `EMAIL_DAILY_LIMIT`, `EMAIL_CRITICAL_RESERVE`, map usage caps | Bounded cost defaults, provider-specific validated reset rules |
| `BACKUP_ENABLED`, backup encryption key if used | Conditional backup only |

Document placeholders in `.env.example`, validate on startup for enabled services, fail closed if required configuration missing. Secrets never committed or prefixed `NEXT_PUBLIC_` except deliberately restricted browser map key. Use safe default flags OFF for unvalidated providers. Rotate compromised keys and revoke dependent credentials. Protect Atlas network access according to hosting capabilities; avoid claiming fixed Vercel egress IP on free plan. If broad IP allowlisting is necessary for serverless access, assess risk explicitly, use strong credentials/TLS/least privilege, and document the residual exposure before launch. Do not weaken authorization to make deployment easier.

### 17.3 Operational runbook (minimal)

- **DB unavailable:** return 503 without accepting destructive mutation; bounded retries; verify Atlas connectivity, IP access, cluster status/limits. Do not bypass expiry checks when DB unavailable.
- **Email quota/outage:** keep jobs durable, preserve priority, display queued/unknown/failed states, manual guest link fallback. Auth email failure is a launch blocker, not solved by guest manual sharing.
- **Maps quota/outage:** disable search via flag/circuit breaker, retain manual records, show actual provider error without leaking keys.
- **Storage outage:** block uploads/download URL generation where unavailable; preserve metadata/reservations, retry cleanup and never make private bucket public to compensate.
- **Scheduler failure:** check Worker logs/trigger and endpoint auth, rerun protected bounded processor with same idempotency, inspect overdue cleanup; access still denied at expiry.
- **Cost anomaly:** disable affected provider immediately, inspect provider usage and restrictions, rotate exposed keys if needed; no paid upgrade without approval.
- **Security incident:** revoke compromised keys/sessions/invite links, isolate affected service, investigate safe logs, notify affected parties where appropriate, test remediation.
- **Deletion stuck:** keep inaccessible, inspect checkpoint/object manifest, retry until verified; do not force-delete root first or reopen wedding.
- **Deployment failure:** rollback compatible code, verify migration/index state, never point preview to prod.

Use structured logs with request/job ID, status, safe error code, duration and stage; avoid personal data, guest tokens, credentials or raw request bodies. Keep minimal retention. Operational health endpoints should expose no tenant data; monitor provider quotas, DB storage/connections, queue backlog, scheduler last success, failed deletions. No analytics SDK and no platform admin UI. Use provider console/developer scripts with access controls for maintenance.

## 18. Testing and release plan

### 18.1 Automated testing strategy

| Layer | Tool | Focus |
|---|---|---|
| Unit | Vitest | Money math, event expiry/timezone, Zod schemas, permission predicates, template dedupe, job retry eligibility |
| Integration | Vitest + dedicated Atlas DEV test DB | Mongoose models/indexes, transactions, scoped APIs, auth, race conditions, quotas, lifecycle cleanup with mocked providers |
| E2E | Playwright | Register/verify/login/reset, couple onboarding, manager join, task board, guest RSVP, website themes, uploads/moderation, export and deletion |
| Provider smoke | Small real integrations after cost gates | Email sender/delivery, R2 upload/delete, Google search/map coverage, cron invocation |
| Manual/accessibility | Browser/device tests | Responsive UI, keyboard navigation, forms, real mobile photo compression and download behavior |

Use synthetic fixtures, unique test DB/tenant prefix, cleanup after test, mock provider calls by default. Never run destructive tests against production. Integration tests use actual MongoDB transaction semantics rather than an in-memory fake for races. Inject controllable clock for expiration/reminders; fake-time tests plus real provider scheduler smoke. CI must fail on lint/type/test errors; test critical E2E before release. Security tests inspect API response DTOs, not only hidden UI buttons.

### 18.2 Critical acceptance and failure tests

| Test | Expected invariant | PRD link |
|---|---|---|
| Two users simultaneously create/join workspaces | One active membership per user; no orphan workspace or duplicate admin slot | 02, 04 |
| Invite reused/revoked/mismatched email | No extra membership | 01, 04 |
| Manager removed with active tasks | Access revoked, unfinished tasks available, completed history preserved | 04, 06 |
| Cross-wedding IDs in requests | No unauthorized read/write or linked record association | NFR-01 |
| Parallel claim of same task | Exactly one owner; 409/refetch for loser | AC-06.01 |
| Release/reopen/complete | Correct owner/admin policy, no manual assignment | AC-06.02 |
| Concurrent installments/duplicate retry | No overpayment or duplicate payment, correct total | 07 |
| Family invite with no email | Manual link works; only selected events visible | 08, 09 |
| Double RSVP or stale revision | One locked submission; admin/manager correction audited | 09 |
| Cancel/reschedule event | Website and invited schedule reflect change; totals/expiry updated | 05, 12, 14 |
| Email exhausted or revoked invitation | Queue resumes, stale message suppressed, no blind duplicate retry | 10 |
| Map denied location, empty results or quota | Clear state and manual vendor fallback; no invented listings | 11 |
| Manager attempts publish or delete entire workspace | Forbidden; admin succeeds with confirmation | 12, 14 |
| Private data in public page/API | Explicit projection excludes contacts, guest RSVP and expenses | 12 |
| Simultaneous media reservations | Quota never committed above cap; storage abuse test within provider limit | 13 |
| Invalid/pending/rejected photo access | Non-authorized user cannot obtain usable URL | 13 |
| Presigned PUT replay/finalize retry | Immutable ready object, no duplicate photo, orphan cleanup after grant expiry | 13 |
| Expiry while scheduler down | New access denied exactly by live timestamp check | 14 |
| Expiry while upload/claim in flight | No late committed wedding data; staged objects cleaned | 14 |
| Partial media/DB deletion failure | Job retries; root remains fenced until verified complete | 14 |
| Restore from pre-deletion backup | Deleted/expired wedding never reappears active | FR-14.05 |
| CSV import errors/export formula values | Clear validation; no silent merge or executable formula | 07, 08 |
| Account password reset/revocation | Single-use token, prior sessions invalidated | 01 |

### 18.3 Incremental delivery and release gates

| Stage | Implementation focus | Exit criteria |
|---|---|---|
| 0 · Feasibility spikes | Auth.js+Mongoose/Vercel, separate Atlas clusters, email/map/storage/scheduler cost tests | Core build works; conditional services gated and evidence recorded |
| 1 · Foundation | Auth/profile, workspace, memberships, dashboard shell, permissions and lifecycle guard | AC 01–04 foundation flows; one membership, tenant isolation and expiry checks verified |
| 2 · Planning | Events, self-claim tasks, expense installments, guests/import/export, manual vendors | AC 05–08 and manual vendor records; race tests, linked changes, summary correctness |
| 3 · Guest experience | Invitations, one-time RSVP, queued email, integrated vendor search, public site | AC 09–12; guest/public separation; safe provider gates passed |
| 4 · Memories and expiry | Direct uploads, moderation, quota, downloads, reminder/deletion jobs | AC 13–14; upload/replay and complete cleanup tests |
| 5 · Production readiness | Responsive QA, load/cost test, restore/recovery if applicable, real-user pilot | All 28 PRD acceptance criteria; no unresolved critical security/privacy/data-loss issues; deployment and rollback verified |

Security and expiry guard begin in Stage 1, not delayed until gallery release. Do not launch real weddings until critical email, media, expiry and discovery viability are verified or owner explicitly approves a revised scope. Stage 0 prototypes may use mocks and developer-only data; mock success is not evidence of provider viability.

## 19. Feasibility gates and open implementation details

### 19.1 External provider gates (not yet tested)

| ID | Check | Pass condition / fallback | Status |
|---|---|---|---|
| G1 | Auth.js + Mongoose + Argon2id + Next.js on Vercel | Compatible pinned versions, registration/login/reset build/run, session revocation and rate limiting tested | OPEN |
| G2 | Atlas separate free clusters | DEV and PROD provisioned in separate projects; transactions/indexes/connectivity and limits verified | OPEN |
| G3 | Brevo without paid domain | Verified sender accepted, auth and guest email delivery tested to controlled Gmail/Outlook/other addresses, reset links safe, actual quota/reset and retry behavior known. If not viable evaluate another genuinely free provider; do not weaken email verification/reset | OPEN |
| G4 | Google Places / Maps | Identify exact billing SKUs/India eligibility, conservative quotas, restricted keys, per-SKU counters, map-load cost controls, legal display/storage and actual search coverage (DJ, caterer, decorator, photographer, makeup in representative Indian cities). If unsafe evaluate OSM-derived service. Keep feature off until safe | OPEN |
| G5 | Cloudflare R2 | Billing setup acceptable after review; storage/operation limits and global headroom, signed CORS uploads, replay/oversize safeguards, private access, moderation and deletion verified. If unsafe evaluate free non-billable alternative with owner approval | OPEN |
| G6 | Cloudflare Cron + Vercel | Free Worker trigger every 5 minutes, authenticated endpoint, bounded job execution, lease/retry recovery and usage measured | OPEN |
| G7 | Hosting and scale | Vercel Hobby eligibility, payload/time limits, region/connectivity and representative load within free allowances | OPEN |
| G8 | Backups | Zero-cost encrypted backup + deletion-aware restore with retention; if unavailable explicitly accept reduced reliability, no auto-enable paid managed backup | OPEN |

No account has been provisioned or billing enabled by this document. The references below verify provider documentation, not actual account eligibility, delivery, costs or performance.

### 19.2 Detailed design defaults and decisions still to validate

These do not reopen the approved technology stack. Document exact choices in database/API design or implementation spikes.

- Final package/runtime versions, Mongoose schema fields, collection naming, validation bounds, index creation strategy and OpenAPI contracts.
- Password/token lifetimes, exact rate limits, session duration and security review; invitation link exchange/redaction approach and key rotation.
- PRD proposed edge defaults (no events → primary date; reopen → Available; admin account deletion requires workspace resolution; new event after submitted RSVP → manual correction). Retained, not presented as separately approved new product decisions.
- Additional proposed safeguards: confirmation for expiry-moving edits; invitation revision semantics; prior-owner/admin reopening; scope and retention of deletion markers; profile media limits; CSV size/row bounds; exact upload/thumbnail/receipt limits; download batch sizes; reminder policies besides the fixed expiry reminders.
- Operational defaults accepted: 20–30-second visible-screen polling, ~5-minute scheduler, capacity up to ten weddings, retryable deletion with normal 24-hour cleanup target. Fine-tune based on measurements and actual quotas without silently changing PRD functionality.
- Backup retention proposal seven days, RPO/RTO uncommitted; finalize only after secure restore/deletion proof. Provider-specific billing controls and alternatives remain pending.

## 20. Decision records and references

### 20.1 Architectural decision record summary

| ADR | Decision | Rationale / trade-off |
|---|---|---|
| ADR-001 | Full-stack Next.js monolith, Node.js | One codebase/deployment, low complexity; serverless execution requires explicit durable jobs |
| ADR-002 | Minimal route-based organization | Solo developer efficiency; reuse shared critical logic instead of repeated guards |
| ADR-003 | Mongoose + MongoDB Atlas | Approved final revision, schemas/models/transactions; manage indexes, query validation and pooled connections |
| ADR-004 | Auth.js Credentials/JWT with custom account lifecycle | Owner choice; additional secure password/verification work and live session checks required |
| ADR-005 | One current membership/user, two fixed roles | Simpler UX and permissions; no concurrent weddings per account; enforce unique indexes |
| ADR-006 | REST + authorized direct server reads | Clear contracts and no needless self-HTTP; reusable guards on both entry points |
| ADR-007 | Atomic/transactional domain rules | No duplicate claim/RSVP/payments; short root fences trade throughput for predictable correctness |
| ADR-008 | Polling instead of WebSockets | Simpler free infrastructure; updates not instantaneous, measured polling cost |
| ADR-009 | Direct compressed private media + quotas | Avoid function payloads and DB blobs; signed-grant abuse and temporary objects need controls |
| ADR-010 | MongoDB job queue + external cron | Durable retry without Redis/worker server; best-effort scheduling and bounded execution |
| ADR-011 | Explicit expiry and resumable cascade | Immediate new access denial, eventual verified physical cleanup; no permanent archive |
| ADR-012 | Conditional external providers | Zero-cost target and no paid domain; viability not guaranteed; no activation before gate |
| ADR-013 | Separate environments and critical workflow testing | Protect real data and establish release evidence; additional dev cluster/CI usage |

### 20.2 Source references

Product source: `Make_My_Marriage_PRD_v1.0.md` (03 December 2026) and the approved architecture Q&A including final Mongoose revision. External provider references checked for this design on 09 December 2026; limits/terms may change, so recheck before activation. Links are official documentation, not proof of account-level testing.

- **R1 — Next.js route handlers and server reads:** [Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers), [Backend for Frontend](https://nextjs.org/docs/app/guides/backend-for-frontend), [Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components).
- **R2 — Auth.js credentials and JWT:** [Credentials](https://authjs.dev/getting-started/authentication/credentials), [Credentials reference](https://authjs.dev/reference/core/providers/credentials), [Errors / unsupported strategy](https://authjs.dev/reference/core/errors), [Session strategies](https://authjs.dev/concepts/session-strategies).
- **R3 — Password security:** [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Proposed parameters require actual runtime calibration.
- **R4 — MongoDB Atlas:** [Free Cluster Limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/), [Manage Clusters](https://www.mongodb.com/docs/atlas/manage-clusters/), [Storage FAQ](https://www.mongodb.com/docs/atlas/reference/faq/storage/). Mongoose implementation references: [Next.js](https://mongoosejs.com/docs/nextjs.html), [Validation](https://mongoosejs.com/docs/validation.html), [Transactions](https://mongoosejs.com/docs/transactions.html), [findOneAndUpdate](https://mongoosejs.com/docs/tutorials/findoneandupdate.html). MongoDB [Atomicity and Transactions](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/).
- **R5 — Brevo quotas:** [Free plan limits](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan), [Pricing plans](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans).
- **R6 — Brevo sender requirements:** [Sender requirements and replacement](https://help.brevo.com/hc/en-us/articles/14925263522578-Comply-with-Gmail-Yahoo-and-Microsoft-s-requirements-for-email-senders), [Domain troubleshooting](https://help.brevo.com/hc/en-us/articles/16045394674066-Troubleshooting-Domain-authentication).
- **R7 — R2 uploads:** [Presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/), [Upload objects](https://developers.cloudflare.com/r2/objects/upload-objects/).
- **R8 — Vercel function limits:** [Functions limitations](https://vercel.com/docs/functions/limitations), [Payload too large](https://vercel.com/docs/errors/function_payload_too_large).
- **R9 — Google Maps costs:** [India pricing](https://developers.google.com/maps/billing-and-pricing/pricing-india), [Places usage and billing](https://developers.google.com/maps/documentation/places/web-service/usage-and-billing), [Manage costs](https://developers.google.com/maps/billing-and-pricing/manage-costs).
- **R10 — Google Maps licensing:** [Places policies and attributions](https://developers.google.com/maps/documentation/places/web-service/policies), [Place IDs](https://developers.google.com/maps/documentation/places/web-service/place-id).
- **R11 — OpenStreetMap fallback:** [OSMF policies](https://operations.osmfoundation.org/policies/), [Tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
- **R12 — Scheduling:** [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/).
- **R13 — Atlas backup cost:** [Free Cluster Backups](https://www.mongodb.com/docs/atlas/backup/cloud-backup/free-cluster-backup/).
- **R14 — Cloudflare R2:** [Get started](https://developers.cloudflare.com/r2/get-started/), [R2 pricing](https://developers.cloudflare.com/r2/pricing/), [Usage-based billing](https://developers.cloudflare.com/billing/understand/usage-based-billing/).
- **R15 — Hosting plan:** [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Vercel limits](https://vercel.com/docs/limits).

---

## Baseline and next deliverables

The approved architecture is **Next.js + Node.js + TypeScript + MongoDB Atlas + Mongoose + Auth.js + Tailwind CSS + shadcn/ui**, with minimal route-based business logic, versioned REST, durable jobs and controlled external integrations. The PRD remains the product source of truth; this document is the architecture source of truth. Any change to product scope or selected core technologies requires explicit review. Provider feasibility remains conditional.

Recommended next: technical feasibility spikes, detailed MongoDB/Mongoose schema and index design, API contract/OpenAPI, user workflows and UI design, then incremental development and verification. Store decisions in version control and link subsequent requirements/tests back to the PRD and this document.
