# Deployment Landmines

Stack-specific warnings for Next.js + Prisma/Postgres + Railway + Anthropic API.

## Next.js App Router
- **Server vs Client boundary**: `fs`, `child_process`, and Prisma can ONLY be used in server components and API routes. Any component using these must NOT have "use client" directive.
- **Route handlers**: API route files must export named HTTP method functions (GET, POST, etc.), not default exports.
- **Dynamic routes**: `[slug]` directories must use `params` prop correctly — it's a Promise in Next.js 15+.
- **Metadata**: Use `generateMetadata` in server components, not in client components.
- **Streaming**: When using Anthropic API streaming in API routes, use `ReadableStream` and proper `Response` objects.

## Prisma + Postgres (hosted-first since Phase 51)
- **Real concurrency**: Postgres has no single-writer safety net. Find-or-create flows need `pg_advisory_xact_lock`; read-modify-write needs `SELECT ... FOR UPDATE` (see `lib/chat-session.ts`, `lib/runner/claim.ts`). Two production races were found by prod-parity tests during the migration.
- **`pg_advisory_lock` is SESSION-scoped, and a `psql` process is a session.** Taking the lock in one `psql -c` and doing the protected work in a *second* `psql` invocation protects nothing: the lock is released when the first process exits. Every statement that must be serialized has to ride in the same invocation (multiple `-c` flags are fine — they share the session). This exact mistake made the test suite non-deterministic for weeks: `pushTestSchema` locked, dropped in one process, then created from the template in another, so parallel test files raced on `CREATE DATABASE ... TEMPLATE test_rig_template` (which errors while anything else is connected to the template), silently fell back to a full `prisma db push`, and blew the 30s hook timeout. Prefer `pg_advisory_xact_lock` in app code, where transaction scope makes this impossible to get wrong. (This was a real latent bug but NOT the cause of the suite's flakiness — see [1.0.D1] in audits/debt.md for that, and for the three hypotheses already disproven.)
- **Migrations, not `db push` (Phase 59).** `railway.json` preDeploy runs `prisma migrate deploy`; the chain starts at `prisma/migrations/0_init` (a baseline of the schema hosted already had).
  **First-deploy cutover — ORDER MATTERS, needs Justin's fresh yes (prod):** (1) verified `pg_dump` of hosted (nonzero, listed); (2) confirm hosted matches the baseline: `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` = 0 against hosted; (3) mark it baselined: `prisma migrate resolve --applied 0_init` against hosted (via a one-shot Railway run or `/api/admin/ops` — not `railway ssh` piped stdin); (4) only then deploy the web service. Deploying first does no damage — `migrate deploy` refuses a non-empty schema with P3005 — but the deploy fails until (3) is done.
  Destructive statements need `-- allow-destructive: <why>` in the migration or `pnpm db:check-migrations` (validate.sh + CI) fails.
  **Batch 64–72 deploy (after the 0_init cutover):** (a) run the duplicate-member check in the header of `20261122000000_tenant_scoping` before deploying; (b) the three additive migrations apply on deploy; (c) after deploy run `pnpm exec tsx scripts/backfill-activity-dispatch-id.ts` once; (d) pre-migration hosted Overseer chat rows have `userId` NULL and are invisible — reassign them to the admin with one UPDATE if that history matters ([66.D1]).
- **Schema changes ride the WEB service's preDeploy** — deploy `tensixtythree-app` before `tensixtythree-runner` after any schema change, or the runner ticks `ColumnNotFound` until restarted.
- **Runner deploys requeue, they don't fail (Phase 67).** The runner handles SIGTERM: it stops claiming, aborts the agent, requeues the row as "interrupted" (dead-letter after 3 attempts) and exits within 25s — keep Railway's drain/grace window at 30s or more. The web service's boot reconcile only touches `runtime: "local"` rows. Wall-clock limit per run: `RUNNER_MAX_WALL_MINUTES` (default 45). Result branches are `cloud/<id>-<attempt>` (`-partial` for unfinished runs).
- **GitHub access is a GitHub App (Phase 74).** `GITHUB_APP_ID` / `GITHUB_APP_PRIVATE_KEY` / `GITHUB_APP_SLUG` go on BOTH services (web checks the installation at connect; runner mints per-repo one-hour tokens). Once set there is no fallback to `GITHUB_TOKEN`: a repo without the app installed fails with an install link — install the app on the operator's own repos BEFORE setting the vars, then remove `GITHUB_TOKEN` from the runner. Created with `pnpm exec tsx scripts/create-github-app.ts` (manifest flow; keys go straight to 1Password).
- **`railway.json` is on a deprecation clock.** The Railway CLI (seen 2026-12-03) warns that Config as Code files (`railway.json` / `railway.toml`) are replaced by `.railway/railway.ts` and that existing files "keep working until 2026-12-01". The preDeploy migration step and the healthcheck both live in `railway.json`. Until the config is moved, check each web deploy's log to confirm `prisma migrate deploy` actually ran.
- **New Railway services IGNORE `railway.json`** (Railpack default): `prisma generate` runs on `postinstall`, and the plain `start` script branches on `RUNNER_MODE` — that is how the runner service boots. Runtime image also lacks git (`RAILPACK_DEPLOY_APT_PACKAGES=git`).
- **JSON is `String`** columns parsed manually (legacy convention) — migrate to native `Json` deliberately.
- **`DATABASE_URL` in `.env.local` wins over everything for the Prisma CLI.** `prisma.config.ts` loads `.env.local`, then `.env`, and uses the dev-container URL only when neither sets `DATABASE_URL`. A leftover value there (an old SQLite `file:` URL, or any other server's URL) silently redirects `pnpm db:migrate`, `pnpm db:seed` and `pnpm db:studio`; `migrate dev` can offer to reset whatever it reaches. Seen 2026-12-07: a stale `file:` URL made `pnpm db:seed` fail with P1010 "User was denied access". When in doubt pass the dev URL on the command line.
- **Local dev URL is `127.0.0.1:51063`, not `localhost`** — `localhost` can resolve to `::1` and trip an "invalid response to SSL negotiation" flake against the container.
- **Hosted Postgres is private-network-only** (correct); there is no TCP proxy. Headless ops go through `/api/admin/ops` (OPS_SECRET), not `railway ssh` (piped stdin is unreliable).

## Security headers and local mode (Phase 70)
- `next.config.ts headers()` sends a CSP baseline (`lib/security-headers.ts`, snapshot-tested), `frame-ancestors 'none'`, HSTS, nosniff. `script-src` keeps `'unsafe-inline'` because the App Router emits inline bootstrap scripts; a new third-party script, font, frame or fetch origin must be added to the CSP deliberately or the browser will block it.
- Local mode (no `AUTH_REQUIRED`): middleware refuses ANY request with a non-loopback Host (DNS rebinding — reads too) and POST/PUT/PATCH/DELETE with a foreign Origin (`lib/local-origin.ts`). Origin-less requests (curl, the Stop hook) still pass. If you reach the local dashboard through a LAN hostname, writes will 403 by design.

## Shell Execution (gh, op CLIs)
- **child_process**: new code uses `execFile` or `spawn` with an argument array (see `lib/runner/git-ops.ts`). Many older call sites pass a command string to `exec` / `execSync`. Always handle stderr.
- **Input sanitization**: NEVER pass user input directly to shell commands. Use argument arrays, or quote every interpolated value where a command string remains.
- **Async handling**: CLI calls can be slow. Use proper timeout handling and don't block the event loop.
- **Auth assumption**: Both `gh` and `op` CLIs are assumed pre-authenticated on the developer's machine.

## Anthropic API
- **Server-side only**: NEVER expose ANTHROPIC_API_KEY to client code. All API calls go through API routes.
- **Streaming**: Use the streaming API for the wizard chat to avoid timeout issues on long responses.
- **Rate limits**: Handle 429 errors gracefully with exponential backoff.
- **Model selection**: never write a model ID at a call site or in a doc. Routes resolve the model through `lib/model-config.ts` (`DEFAULT_CHAT_MODEL`, `UTILITY_MODEL`, plus the per-user and database overrides).
- **Context management**: The wizard chat should include relevant knowledge base entries in the system prompt, not in every user message.

## All Stacks
- **File paths**: Use `path.resolve()` and `path.join()` — never string concatenation for paths.
- **Error boundaries**: Use Next.js `error.tsx` files for graceful error handling per route segment.
- **Loading states**: Use `loading.tsx` for route-level loading skeletons.
- **.env.local**: Never commit. Always have .env.example with placeholder values.

## Cloudflare (edge in front of Railway, since 2026-09-16)
- **Why**: Railway never issued a certificate for the `tensixtythree.com` zone (www stuck ISSUING/VALIDATING_OWNERSHIP for 5+ weeks, fresh hostnames too — ticket drafted). Cloudflare is authoritative DNS (GoDaddy stays registrar) and terminates TLS.
- **The Worker is load-bearing**: `infra/cloudflare/edge-worker.ts` (`tensixtythree-edge`, routes `tensixtythree.com/*` + `www.tensixtythree.com/*`) reverse-proxies to `tensixtythree-app-production.up.railway.app` because Railway's edge returns `x-railway-fallback` for hostnames it hasn't validated — a plain proxied CNAME is NOT enough until Railway's cert lands. Apex and any other hostname 301 to `www`. Origin `Location` headers are rewritten back to `www`.
- **Bring-up is a script, not clicks**: `pnpm infra:cloudflare [--dry-run] [--skip-worker]` (`scripts/cloudflare-setup.ts`) is idempotent upsert-only — it never deletes records. Token lives in 1Password `Cascade` → "TenSixtyThree Cloudflare token". DNS truth: `infra/cloudflare/setup.ts#desiredRecords` (Resend + DMARC + GoDaddy pay/domainconnect stay grey-cloud).
- **Order matters**: zone → NS change at GoDaddy → zone `active` → `BETTER_AUTH_URL=https://www.tensixtythree.com` + redeploy web → OAuth callback URLs. Flipping `BETTER_AUTH_URL` before the zone is active breaks sign-in on the railway.app hostname.
- **SSL mode Full (not Strict)**: the origin cert is Railway's `*.up.railway.app`, valid for the origin hostname the Worker fetches, so Full is safe. Never set Flexible (auth cookies are `Secure`).
- **Two proxies = two hops**: Railway appends Cloudflare's egress to `x-forwarded-for`, so "last hop" is NOT the client any more. `lib/client-ip.ts` trusts `cf-connecting-ip` only when the Worker presents `x-edge-secret` matching `EDGE_SHARED_SECRET`; `middleware.ts` writes the answer to `x-client-ip` on every request (rate limiters + Better Auth `ipAddressHeaders` read that) and 403s direct-to-origin traffic (except `/api/health`, Railway's healthcheck). Rollout/rotation ORDER: Worker binding first (`EDGE_SHARED_SECRET=$(op read "op://Cascade/TenSixtyThree EDGE_SHARED_SECRET prod/password") pnpm infra:cloudflare`), then deploy app code, then set the Railway var. Setting the app var before the Worker sends the header = total 403 outage; unset the var to roll back.
- **Exit path**: when Railway issues the cert, delete the Worker routes (keep the proxied CNAMEs), unset `EDGE_SHARED_SECRET` on the app, and the app is served by Railway's edge directly.
