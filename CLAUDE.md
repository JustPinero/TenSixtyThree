# TenSixtyThree — AI-Powered Multi-Project Orchestration
> Also answers to **1063** / **10-63** — same product, radio shorthand. Use interchangeably in requests and docs.
Hosted (Cloudflare edge -> Railway) + local-first Next.js dashboard with an AI dispatcher (the Overseer) that manages Claude Code sessions across projects. v1.0 features: fleet health + progress, local tmux dispatch AND a hosted cloud runner (Agent SDK, second Railway service: claim → clone → unprivileged agent session → branch → PR), knowledge harvesting + brain-sync, Stop-hook session feedback (webhook + spool + quarantine), dispatch outcomes + watchdog, morning briefings, invite-only auth (Better Auth: email code / password / OAuth, admin bootstrap), multi-org workspaces (shared projects, typed feed, member invites), kanban boards + milestones + Linear import, per-project tenancy, BYOK Anthropic keys, 12 theme packs with prebuilt assistant personas, and a public demo sandbox with a persona-guided tour.

## Stack & Commands
Next.js 16 (App Router) | TypeScript strict | Tailwind CSS 4 | Prisma 7 + Postgres (local: docker-compose.dev.yml) | Vitest + Playwright

- `pnpm dev` — start dev server
- `pnpm build` — production build
- `pnpm test` — run Vitest
- `pnpm lint` — run ESLint
- `pnpm exec tsc --noEmit` — type check
- `pnpm db:migrate --name <change>` — schema change → new migration (`prisma migrate dev`; `prisma.config.ts` takes `DATABASE_URL` from `.env.local`, then `.env`, and falls back to the dev container only when neither sets it, so check what those files hold first); then `pnpm exec prisma generate`. Hosted applies with `prisma migrate deploy`. Never `db push` (Phase 59)
- `pnpm start:runner` — run the cloud runner locally (needs `ANTHROPIC_API_KEY`, optional `GITHUB_TOKEN`)
- `scripts/validate.sh` — the full gate, the same script CI runs (needs Node 22)

## Key Architecture
- `app/api/overseer/chat/` — Overseer AI chat (Claude Sonnet, streaming)
- `app/api/webhook/session-complete/` — receives Stop hook pings from Claude sessions
- `lib/claude-dispatcher.ts` — dispatches Claude Code sessions (single, batch, agent teams)
- `lib/health-engine.ts` — computes project health from filesystem
- `lib/progress-engine.ts` — computes progress score (phases + tests + build readiness)
- `lib/escalation-detector.ts` — parses session logs for [NEEDS ATTENTION], [LESSON], [HUMAN TODO]
- `lib/access.ts` — the real access check: every API route calls one of its `require*` helpers or is listed in its `PUBLIC_ROUTES` (`lib/route-auth-coverage.test.ts` enforces it). `lib/auth.ts` is Better Auth (invite-only via `lib/invite-gate.ts`); `middleware.ts` + `lib/route-guard.ts` are the edge gate, which only checks that a session cookie exists
- `lib/orgs.ts`, `lib/org-context.ts`, `lib/project-access.ts` — multi-org, active-org resolution, project visibility matrix (owner / org-shared / admin / demo / local)
- `lib/runner/*` + `scripts/runner.ts` — cloud runner (claim/lease, SDK stream fold, job executor, uid drop, push + PR); `app/api/dispatch/cloud/*`
- `lib/boards.ts`, `lib/linear-sync.ts` — kanban core + Linear import; `lib/demo.ts` — demo sandbox seed/sweep; `lib/crypto-box.ts` — AES-GCM for BYOK/Linear keys
- `lib/theme-registry.ts` + `lib/persona-prompt.ts` — theme packs / assistant personas (reach the model's system prompt)
- `lib/env-manifest.ts` — every env var, scoped; `/api/health` self-diagnoses hosted env
- `infra/cloudflare/*` + `scripts/cloudflare-setup.ts` — the edge. Cloudflare is authoritative DNS + TLS and the Worker `tensixtythree-edge` proxies www -> the Railway origin (Railway never issued a cert for this zone). `pnpm infra:cloudflare` is the idempotent bring-up. Canonical host is **https://www.tensixtythree.com**; the railway.app URL is origin-only.
- `lib/client-ip.ts` + `middleware.ts` — behind two proxies the last `x-forwarded-for` hop is Cloudflare, not the client. Rate limits and Better Auth read `x-client-ip`, which middleware pins; `cf-connecting-ip` is trusted only when the Worker presents `EDGE_SHARED_SECRET`.
- `app/components/ui/*` — shared primitives (`Toggle`, `Markdown`). Use the `.input` and `.focus-ring` classes from globals.css rather than re-deriving field/focus recipes; `--muted` and `--text-micro` are the readable floors. Contrast is enforced per theme pack by `lib/theme-contrast.test.ts`.
- `lib/model-config.ts` — `DEFAULT_CHAT_MODEL` and `UTILITY_MODEL`. **Never hardcode a model ID**; published IDs carry no date suffix.
- **Postgres** everywhere: local dev via `docker compose -f docker-compose.dev.yml up -d` (container `tensixtythree-pg`, `127.0.0.1:51063`); hosted = Railway Postgres. No SQLite remains.

## References (read on demand)
None of these load automatically. Read the one that matches the work before starting it. `ls references/` shows the rest, which are design notes for single features.
- `references/schema.md` — every model, field, index and cascade rule. Read before changing `prisma/schema.prisma`, writing a migration, or querying a model you have not read this session.
- `references/architecture.md` — the stack table, the dispatch flow, and the numbered decision log (why auth, tenancy, the runner and the demo work the way they do). Read before a design decision, a new integration, or a change to any of those areas.
- `references/deployment-landmines.md` — Railway, Cloudflare, migration and env traps, each of which has cost an outage or a failed deploy. Read before any deploy, env var change, migration against hosted, or change to `infra/`, `railway.json` or `middleware.ts`.
- `references/api-contracts.md` — request and response shapes for every route. Read before adding or changing a route under `app/api/`, and update it in the same request.
- `references/env-vars.md` — every env var by scope (source of truth: `lib/env-manifest.ts`). Read before adding or renaming one.

## Handoff, deploys and merges
- `.claude/handoff.md` is the running state document and the decision log. Never delete it. Keep current state at the top and append dated entries at the end (decisions, and any authorization for a destructive action in the operator's own words). The session hook shows only the start and end of a long file, so read the whole file before acting on it.
- Hosted deploys are manual: `railway up --service tensixtythree-app --ci`, web before runner after a schema change. A production deploy, a merge to `main`, and anything run against the hosted database each need the operator's explicit yes in the current conversation.

## Action Loop
Every request follows: **Prime → Plan → Red → Green → Validate**
1. **Prime**: Read the request file in requests/. Check .claude/handoff.md for context, and read the reference doc the work touches (see References). Check knowledge/ for existing solutions.
2. **Plan**: Identify files to create/modify. Map each acceptance criterion to a specific test. Confirm approach.
3. **Red (write failing tests)**: Write tests for EVERY acceptance criterion BEFORE writing implementation code. Run `pnpm test` — they should FAIL. This is your contract for "done."
4. **Green (implement until tests pass)**: Write code until all tests pass. Run tests frequently. Commit at logical checkpoints.
5. **Validate**: Run `scripts/validate.sh` — this is the same script CI runs. Nothing should fail in CI that wasn't caught here. Verify every acceptance criterion has a passing test. Update references/ if schema or API contracts changed.
If validate fails, fix before moving on. Never skip validation.
When blocked, log to audits/debt.md and continue with what's unblocked.
After completing a request, update .claude/handoff.md and state the next request number.

## Coding Standards
1. TypeScript strict — no `any`, no `@ts-ignore`, no `as unknown as`
2. Server components by default — `"use client"` only for useState/useEffect/event handlers/browser APIs
3. Prisma queries only in server components and API routes — never in client components
4. Tailwind for all styling — no inline styles, no CSS modules
5. All async operations properly awaited — no floating promises

## Testing Protocol (TDD — NOT OPTIONAL)
**Tests first (strong default):** For business logic, API routes, services, utilities — write failing tests FIRST from the acceptance criteria, then implement until green. Tests define "done."
**Tests after (escape hatch):** UI components and exploratory work only — implement first but tests MUST exist before the request is marked complete. State why you're using this escape.
**Never optional:** No request is complete without tests. The Execute step is: (1) write failing tests from acceptance criteria, (2) implement until tests pass, (3) verify with validate.sh.
**Test-driven requests:** Each request file lists "Tests to Write" — these are written FIRST as failing tests. Failing tests guide the implementation. When all tests pass, the request is done.

## Git Workflow
Branch per phase: `phase-N-description`. Commit after each logical unit of work. Commit message format: `type(scope): description` (feat, fix, refactor, test, docs, chore). PR per request when prWorkflowEnabled.

## Compaction
After compaction Claude Code reloads this file by itself, and the coqui-kickoff hook re-injects the start and end of `.claude/handoff.md` plus the open debt. Then read the handoff in full, the current request file under requests/, and the reference doc the work needs.

## Definition of Done
A request is done when: all acceptance criteria met, all tests pass, `scripts/validate.sh` passes, references/ updated if needed, handoff.md updated, no new untracked debt introduced without logging it.

## Knowledge Base
Before solving novel problems, check knowledge/ for existing solutions from other projects. If you discover a reusable lesson, tag it with [LESSON] in your handoff notes for the harvester to pick up.
