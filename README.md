# LendLoop

A community lending library. Anyone can browse what is on the shelf. Signed-in members list items, ask to borrow them, and close the loan when the item comes back. Admins can manage every listing, request, and role. Convex enforces the rules. n8n sends the mail.

## Architecture

```text
Browser (Next.js)
  public catalog  ----------------------+
  signed-in pages (Clerk session)       |
                                        v
                                   Convex
                    users, items, loans, activity, idempotency
                                        |
                    HMAC POST loan.requested
                                        v
                                      n8n
                    daily schedule -----+---- HMAC GET /n8n/loans/overdue
                                        +---- HMAC POST /n8n/loans/remind
                                        |
                                   error workflow
```

| Piece | Role |
| --- | --- |
| Next.js (App Router) | Public catalog and the signed-in views |
| Clerk | Sign-in. The session token is checked by Convex |
| Convex | Data, loan state machine, RBAC, HTTP endpoints for n8n |
| n8n | Request notification and the daily overdue job |

Loan states are `requested`, `approved`, `declined`, `returned`, and `overdue`.

- A member may move `requested` to `approved` or `declined`, and `approved` or `overdue` to `returned`.
- Only the signed n8n write-back may move `approved` to `overdue`.
- `declined` and `returned` are terminal.
- Due dates are end-of-day UTC, between 1 and 90 days out. Approving a request whose proposed date has already passed requires a new date.

The public catalog query returns `_id`, `name`, and `category`. Owner, email, and description are not on that function. Signed-in members get the description and whether they can request the item, still without the owner's name. Borrower contact details show up only on the owner's incoming request, and admins can see both sides.

## Local setup

Requirements: Node 22, Docker, a Clerk application, a Convex account.

```bash
npm install
cp .env.example .env.local
cp .env.example .env
```

Fill `.env.local` for Next.js. Fill `.env` for Docker. Generate the two secrets with `openssl rand -hex 32` and use the same `LENDLOOP_HMAC_SECRET` in both places and on the Convex deployment.

### Clerk

1. Create an application at [clerk.com](https://dashboard.clerk.com).
2. Turn on the Convex integration (Configure → Integrations → Convex). That issues a JWT template named `convex`.
3. Copy the publishable key and secret key into `.env.local`.
4. Copy the Frontend API URL (`https://<your-instance>.clerk.accounts.dev` in development) for the Convex env var below.

Routes `/listings`, `/requests`, `/incoming`, `/activity`, and `/admin` call `auth.protect()`. The catalog, sign-in, and sign-up stay public. `proxy.ts` is the Next.js 16 name for the Clerk middleware file.

### Convex

```bash
npx convex dev
```

The first run links this folder to a deployment and writes `CONVEX_DEPLOYMENT` plus `NEXT_PUBLIC_CONVEX_URL`. Put that URL in `.env.local`. The HTTP actions live on the matching `.convex.site` host (`CONVEX_SITE_URL`).

Then set the deployment env:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-instance.clerk.accounts.dev
npx convex env set LENDLOOP_HMAC_SECRET "$(openssl rand -hex 32)"
npx convex env set ADMIN_EMAILS you@example.com
npx convex env set N8N_LOAN_REQUESTED_WEBHOOK_URL https://your-n8n.example/webhook/loan-requested
```

`ADMIN_EMAILS` is a comma-separated list. Those addresses are promoted to admin on sync, and a later sync will not demote them. Everyone else starts as a member. An admin can promote or demote other people from `/admin`. The last admin cannot demote themselves.

Leave `N8N_LOAN_REQUESTED_WEBHOOK_URL` unset until n8n is reachable. Requests still succeed; the activity feed records `notification.skipped`.

Convex Cloud cannot call `localhost`. For the request webhook, expose n8n with a tunnel (or deploy it) and use that public URL. The daily job runs inside n8n and calls Convex, so that direction works without a tunnel.

### n8n

```bash
docker compose up -d
```

Open `http://localhost:5678`, create the owner account, then import:

- `n8n/request-notification.json`
- `n8n/overdue-reminders.json`
- `n8n/error-handler.json`

The two jobs reference the error workflow by the id in the export. If an import assigns a new id, open each job → Settings → Error workflow → **LendLoop Error Handler**.

Activate all three. The request webhook path is `loan-requested`. Copy the production URL into `N8N_LOAN_REQUESTED_WEBHOOK_URL`.

`node n8n/assemble.mjs` rewrites the three JSON files from `n8n/canonical.js` and `n8n/hmac.js`. Run it if you change the signing code, then commit the JSON.

`NOTIFY_MODE=log` writes the message into the execution. `NOTIFY_MODE=email` uses the SMTP credential named **LendLoop SMTP** on the Email nodes (create it in n8n, then reselect it on those nodes). `ALERT_EMAIL` receives error-workflow mail in email mode.

### App

```bash
npm run dev
```

Sign up with an `ADMIN_EMAILS` address, list an item, and request it from a second account.

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Next.js | Clerk browser key |
| `CLERK_SECRET_KEY` | Next.js | Clerk server key |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | Next.js | `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Next.js | `/sign-up` |
| `NEXT_PUBLIC_CONVEX_URL` | Next.js | `*.convex.cloud` |
| `CONVEX_SITE_URL` | n8n | `*.convex.site` |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex | Clerk Frontend API URL |
| `LENDLOOP_HMAC_SECRET` | Convex and n8n | Shared HMAC key |
| `N8N_LOAN_REQUESTED_WEBHOOK_URL` | Convex | n8n production webhook |
| `ADMIN_EMAILS` | Convex | Bootstrap admins |
| `N8N_ENCRYPTION_KEY` | n8n | Credential encryption |
| `NOTIFY_MODE` | n8n | `log` or `email` |
| `NOTIFY_FROM_EMAIL` | n8n | From address |
| `ALERT_EMAIL` | n8n | Error-workflow recipient |
| `GENERIC_TIMEZONE` | n8n | `UTC` |

`.env.example` lists them. Real values stay in `.env` / `.env.local`, which are gitignored.

## Authorization

Every public mutation and query starts with `requireUser` or `requireAdmin` in Convex. The UI hides buttons; it is not the enforcement.

| Action | Member | Admin |
| --- | --- | --- |
| Create a listing | Own account | Own account |
| Edit or remove a listing | Owner, and only with no open loan | Any listing |
| Request a loan | Not their own item, and only one open loan per item | Same |
| Approve or decline | Owner of the item | Any request |
| Mark returned | Owner or borrower | Any active loan |
| Change roles | No | Yes, except demoting the last admin |
| Read every loan, item, and activity row | No | Yes |

Roles live on the Convex `users` row. The client cannot pass a role into `users.store`.

## HMAC, idempotency, retries

Both callers sign the raw body they send. The payload is:

```text
{timestamp}.{METHOD}.{path}.{body}
```

`body` is canonical JSON: object keys sorted, no insignificant whitespace, `undefined` rejected. GET uses an empty body. The headers are `X-LendLoop-Timestamp` (unix milliseconds) and `X-LendLoop-Signature` (hex HMAC-SHA256). A timestamp more than five minutes off is rejected, which limits replay. Comparison is constant-time. The same helper is used by Convex and, copied byte-for-byte from `n8n/canonical.js`, by the workflows. `tests/n8n-workflows.test.ts` fails if the copies drift.

Paths:

| Call | Method | Path |
| --- | --- | --- |
| Convex → n8n, new request | POST | `loan-requested` |
| n8n → Convex, list due loans | GET | `/n8n/loans/overdue` |
| n8n → Convex, record a reminder | POST | `/n8n/loans/remind` |

**Idempotency.** The overdue list includes `idempotencyKey` of the form `remind:{loanId}:{YYYY-MM-DD}` (UTC). The write-back must echo that key. Convex stores the result under the key and returns the same JSON on a retry, including when two workers race (the mutation conflicts and the loser sees the row). A key for a loan that is not due, or that is already `returned` / `declined`, is stored as a no-op so retries do not flap the row. `reminderSentAt` is the server clock, and a loan already reminded today is left out of the next list. Request notifications dedupe in n8n workflow static data on `loanId`, and Convex records `requestNotifiedAt` after a 2xx so a scheduler retry does not send a second webhook when the first one succeeded.

**Retries.** Convex posts the request webhook up to three times, waiting 0ms, 400ms, then 1200ms. Non-retryable 4xx responses stop the loop. If every attempt fails, the action records `notification.failed` and throws, so the Convex scheduler retries the action with its own backoff. n8n refetches the overdue list after 1s and then 2s, and retries the write-back after 1s, 2s, and 4s. Each write-back attempt is signed again so the timestamp stays inside the five-minute window. The email nodes retry three times, two seconds apart. A thrown error, including a write-back that is still failing, starts **LendLoop Error Handler**, which logs the execution and optionally emails `ALERT_EMAIL`.

## Scripts

```bash
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
```

GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck, and tests on pull requests and on `main`. Tests do not need Clerk, Convex, or n8n credentials. Convex functions are exercised with `convex-test`; HMAC and the state machine have direct unit tests.

## Production notes

**Scaling.** The catalog and the overdue scan read whole status partitions and cap the reminder batch at 200 loans. That is fine for a neighborhood shelf and wrong for a large one. Add cursor pagination on items, loans, and activity, and an index that can answer "approved and due before now" without collecting every approved loan. Run n8n in queue mode with more than one worker once executions overlap. Workflow static data is per instance, so request-notification dedupe should move to the Convex idempotency table (the write-back already uses it) before n8n is horizontally scaled. Keep the Convex action's short retry, and put a dead-letter view on `notification.failed` rather than growing the in-process loop.

**Security.** RBAC is in Convex. The public query projects three fields. Machine calls require HMAC, a fresh timestamp, and, on the write-back, a well-formed idempotency key. Secrets are env vars. Turn on n8n basic auth or put the editor behind a VPN; the webhook itself stays public and is authenticated by the signature. Serve n8n and Convex over HTTPS only. Code nodes need `crypto` and, today, `$env`, so the container sets `NODE_FUNCTION_ALLOW_BUILTIN=crypto` and `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`. That flag exposes env to anyone who can edit a workflow. In production, run task runners in external mode, allowlist `crypto` in the runner config, and prefer not to give editor access to the same people who do not already hold the HMAC secret. Rotate `LENDLOOP_HMAC_SECRET` by accepting two secrets for a deploy, then dropping the old one. Prune n8n executions (compose sets a 7-day max age) so owner emails do not sit in execution data longer than they need to. Clerk JWTs are verified by Convex; do not trust a role claim from the browser.

**Monitoring.** Convex function logs and the dashboard show failed actions. The activity feed is the product audit log (`loan.requested`, `loan.overdue`, `notification.sent`, `notification.failed`, role changes). The n8n error workflow is the alert path for workflow failures. Next, add an uptime check that the daily execution exists, alert if `notification.failed` grows, and ship Convex logs to the same place as the rest of the platform. A useful health query is "approved loans past due with no `reminderSentAt` today".

**What I would do next.** Page the lists. Remind the borrower the day before a due date, not only after it. Add photos and a quantity for items that are not unique. Replace SMTP-or-log with a provider that has templates and bounce handling. If this becomes more than one community, model communities explicitly instead of a single global shelf. Let an owner propose a different due date without declining. Add a dispute state between `overdue` and `returned`.
