# Security guidance — TenSixtyThree

A hosted, multi-tenant Next.js app (Cloudflare edge → Railway, Postgres) that also runs local-first for a single operator. It dispatches Claude Code sessions, runs an agent in a cloud runner with write access to users' repos, stores users' API keys, and receives webhooks. This repository is public.

## Critical paths (recommend `/code-review ultra` at phase-complete)
- `lib/access.ts`, `lib/auth.ts`, `lib/auth-helpers.ts`, `lib/invite-gate.ts`, `lib/route-guard.ts`, `middleware.ts` — the per-route access check, sign-in, the invite gate, the edge gate
- `lib/project-access.ts`, `lib/org-context.ts`, `lib/orgs.ts` — who can see which project and org
- `lib/runner/**`, `lib/github-app.ts`, `lib/github-access.ts`, `app/api/dispatch/cloud/**` — the cloud runner and its GitHub credentials
- `lib/crypto-box.ts` and anything that reads `anthropicKeyEnc` or `linearKeyEnc` — sealed user and org keys
- `app/api/admin/ops/**`, `app/api/webhook/**`, `app/api/demo/**` — routes the edge gate treats as public
- `lib/client-ip.ts` — the address every rate limit keys on
- `lib/claude-dispatcher.ts` — builds and runs shell commands (local mode)
- `prisma/schema.prisma`, `prisma/migrations/**` — applied to hosted Postgres on deploy

## Tenancy and auth
- The edge middleware only checks that a session cookie is present. The real check is in `lib/access.ts`: every route handler calls one of `requireUser`, `requireSignedIn`, `requireAdmin`, `requireNonDemo` or `requireLocalMode` (or `activeOrgContext`), or is listed in `PUBLIC_ROUTES`. `lib/route-auth-coverage.test.ts` fails a route that does neither.
- Project reads and writes also go through `lib/project-access.ts`. A project the caller cannot see is 404; a visible project the caller may not change or run is 403; org, board and milestone routes answer 403 to non-members.
- Scope every query to the viewer: owned projects, org-shared projects, or admin. An id in the request path or body is never proof of access (the 1.0 org-share IDOR was this).
- Users are created only through the invite gate. Do not add a second creation path.
- Demo users get canned replies and are refused dispatch, admin and BYOK. Check the persisted `User.isDemo` flag, not the email pattern.
- Local mode (no `AUTH_REQUIRED`) trusts the operator, so middleware refuses a non-loopback host on every method and a foreign-origin write (`lib/local-origin.ts`). It covers every route: do not add a matcher exemption. A request with no `Origin` header passes, so this stops browsers, not other local processes.

## Secrets
- No secret value in this repo, in a log line, in an error returned to a client, or in a PR body. `.env*` files are never committed.
- BYOK Anthropic keys and Linear keys are stored only sealed (AES-256-GCM). Never return a decrypted key from a route, and never write one to activity, usage or tool-call rows.
- Model calls are server-side only. No key reaches client code.
- `OPS_SECRET`, `EDGE_SHARED_SECRET` and the webhook secret are compared in constant time and never logged. The Stop-hook webhook is refused on hosted (403), and locally its secret is optional: with no secret file it accepts any caller that can reach the loopback port.

## Cloud runner
- The agent process runs as the unprivileged `tsagent` user. Its environment is an explicit allowlist in `lib/runner/real-deps.ts`: the model key the run bills to, `PATH`, `HOME` and `TMPDIR`. Do not add to it.
- GitHub access is a one-hour installation token scoped to one repo. A personal `GITHUB_TOKEN` is read only when no GitHub App is configured, which is local development; hosted must not set one.
- The agent process never sees a GitHub credential. Git runs as the runner, outside the agent's tree, and the token reaches it only as an env-supplied `http.extraHeader` (`lib/runner/git-ops.ts`): never in a URL, an argument, `.git/config` or a log line.
- Repo content, issue text and model output are untrusted. They never become shell strings, paths outside the checkout, or a reason to widen permissions.

## Shell execution
- New code runs a child process with `execFile` or `spawn` and an argument array, as `lib/runner/git-ops.ts` does. Many older call sites (`lib/github.ts`, `lib/scanner.ts`, `lib/health-engine.ts`, `lib/claude-dispatcher.ts` and others) pass a command string to `exec` or `execSync`: when you touch one, move it to an argument array or keep every interpolated value quoted.
- Never put a database, request or webhook value into a command string unquoted. The dispatcher builds tmux command strings from single-quoted values, and the prompt reaches it through a temp file, never inline.
- Give a child process a timeout and handle its stderr.

## External input
- Validate webhook and API payloads before any database or filesystem work. The session-complete ingest checks that the project path is inside the projects directory before either (`lib/webhook-ingest.ts`).
- Build paths with `path.join` or `path.resolve`, and re-check containment after resolving symlinks.
- JSON columns are `String`: parse defensively. A malformed value must not take down health, progress or the dashboard.
- The client address is `x-client-ip`, which middleware sets. Do not read `x-forwarded-for` or `cf-connecting-ip` directly.
- A new third-party script, font, frame or fetch origin needs a deliberate CSP change in `lib/security-headers.ts`.

## Database
- Postgres only. Schema changes are migrations (`pnpm db:migrate`), applied to hosted by `prisma migrate deploy`. Never `prisma db push`, and never `migrate reset` against hosted.
- A destructive migration needs `-- allow-destructive: <why>` and a verified dump of hosted first.
- Find-or-create needs `pg_advisory_xact_lock`; read-modify-write needs `SELECT ... FOR UPDATE`.
