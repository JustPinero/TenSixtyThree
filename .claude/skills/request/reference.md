# Request loop reference

## Where things live
- `requests/phase-<N>-<slug>/PHASE.md` — the request. Acceptance criteria are
  under "AC → tests".
- `.claude/handoff.md` — current state and the decision log. **Gitignored**,
  so it never arrives via a clone; read it from disk. The session hook
  injects only its start and end when it is long, so read the file itself.
- `audits/debt.md` — open debt with IDs (`[1.0.D1]`, `[51.D1]`, ...).
- `references/` — architecture and decision log, schema, deployment
  landmines, env vars, API contracts. None of it loads automatically:
  CLAUDE.md says when to read each one.

## Gate commands
| Purpose | Command |
|---|---|
| Full gate (what CI runs) | `bash scripts/validate.sh` |
| Tests only | `pnpm test` |
| Types | `pnpm exec tsc --noEmit` |
| Lint | `pnpm lint` |
| Local database up | `docker start tensixtythree-pg` |

The gate needs Node 22 (`lib/runtime-pin.test.ts` fails on any other
major). Run `node -v` first; another Node earlier on `PATH` shadows the
version manager's.

## Test harness
Database-backed tests use `createDispatchRig()` from
`tests/harness/dispatch-rig.ts`, which clones the `test_rig_template`
database over an in-process connection. `tests/harness/no-sqlite.test.ts`
keeps the retired driver from coming back.

## What is queued
Not recorded here, because it goes stale. `.claude/handoff.md` has the
current phase and the next request number, and `ls requests/` shows what
exists.
