# Phase 79 — Claude config refresh (review of 2026-12-07)

A review of everything that steers Claude Code in this repo, checked
against the current Claude Code docs. Config and docs only; no app
behaviour changes.

- **Always-loaded context.** CLAUDE.md `@`-imported three reference docs
  (architecture, schema, landmines): 57 KB loaded into every session and
  again after every compaction. `@path` imports the whole file; it is not
  a lazy pointer. CLAUDE.md now names each reference with a "read this
  when" trigger, `.claude/rules/db.md` repeats the schema trigger where it
  applies, and the commands move under "Stack & Commands".
- **Security guidance** (`.claude/claude-security-guidance.md`, read by the
  security-guidance plugin on every edit) still described the pre-1.0 app:
  local-first, a live `./dev.db`, "use `prisma db push` (not `migrate`)".
  Rewritten for the hosted, multi-tenant app.
- **Hooks.** One of the two PostToolUse hooks ran `npx prettier --write`.
  Prettier is not a dependency and has no config here, so `npx` fetched
  whatever version was current and reformatted the whole edited file with
  defaults, in a codebase where 454 of 658 source files do not match
  those defaults. Removed; ESLint stays the style gate. (Adopting
  Prettier properly would be its own phase: a pinned devDependency, a
  config, and one reformat commit.)
- **Request skill.** `$1` is the second argument (arguments are 0-based);
  the skill meant `$ARGUMENTS`. SQLite-shim and queued-phase notes removed.
- **Reference drift** found by the drift-auditor agent: hosted preDeploy is
  `migrate deploy` (architecture said `db push`), result branches are
  `cloud/<id>-<attempt>`, the public-route list, Reminder / HumanTask /
  CascadeConfig fields, index lines, a duplicate decision number, a file
  that no longer exists, pinned model IDs.
- **Reference drift, second pass**: `references/env-vars.md` (four
  variables, the platform set and every runner scope were missing; the
  runner's boot requirements were wrong), `references/api-contracts.md`
  (cloud dispatch refusals, `/api/brains` DELETE, `/api/settings/model`
  `service`, the auth preamble), and a new landmine: `DATABASE_URL` in
  `.env.local` redirects the Prisma CLI.
- `.claude/settings.proposed.*` removed: the hook part is applied here, and
  the rest concerns the operator's personal settings, which do not belong
  in this repo.

## AC → tests (`lib/claude-config.test.ts`)
- Project hooks only invoke tools listed in package.json.
- Security guidance: no SQLite / `dev.db` / `db push (not migrate)` /
  `/ultrareview`; names the hosted critical paths; under 6 KB (the plugin
  caps combined guidance at 8 KB).
- The request skill uses `$ARGUMENTS`, never `$1`.
- No concrete model ID in CLAUDE.md, the `.claude/` docs or `references/`.
- Every repo path named in CLAUDE.md and the `.claude/` docs exists.
- CLAUDE.md is at most 200 lines, and CLAUDE.md plus whatever it
  `@`-imports is at most 16 KB.

## AC → tests (`lib/env-manifest.test.ts`)
- `references/env-vars.md` has a table row for every manifest variable,
  names none the manifest lacks, and gives each the manifest's scope.
  (Red first: eleven variables and all runner scopes were missing.)

Prose accuracy of the other reference docs has no unit test (escape
hatch: it is documentation). It was verified by a second drift-auditor
pass over the changed files, which also made a first pass over
`references/api-contracts.md` and `references/env-vars.md`. That pass
corrected this phase's own first draft in several places: the per-route
check lives in `lib/access.ts` (not `lib/auth-helpers.ts`), 404 versus
403, how the runner's git token travels, and how shell commands are
really built. It also found the env and API contract drift fixed here.

## Not changed here
- App behaviour. Two description strings in `lib/env-manifest.ts` and a
  comment in `prisma/seed.ts` were corrected; nothing else under `app/`
  or `lib/` changed.
- What the review found in the app's own Claude calls is logged as
  [79.D1] and [79.D2] in `audits/debt.md`.
