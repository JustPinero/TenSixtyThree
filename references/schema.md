# Data Model Reference

> Source of truth: `prisma/schema.prisma`, shipped as the migration chain in
> `prisma/migrations/` (baseline `0_init`, Phase 59). Change the schema with
> `pnpm db:migrate --name <change>`, never `db push`; update this file to match.
>
> Table names for raw SQL: the Better Auth tables and everything added from
> Phase 54 on are mapped to snake_case with `@@map` (`user`, `session`,
> `account`, `verification`, `organization`, `member`, `invitation`,
> `user_invite`, `org_post`, `org_project_share`, `milestone`, `board`,
> `board_column`, `ticket`). The older models keep their PascalCase names.

## Project
The central entity. Represents a software project being monitored.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| name | String | — | Display name |
| slug | String | — | Unique, URL-safe identifier |
| path | String | — | Absolute filesystem path |
| status | String | "building" | building, complete, deployed, backburner, paused, archived |
| stack | String (JSON) | "{}" | Frontend, backend, db, hosting, language |
| currentPhase | String | "phase-1-foundation" | Current development phase |
| currentRequest | String? | null | Current request number (e.g., "2.3") |
| health | String | "idle" | healthy, warning, blocked, idle |
| healthDetails | String (JSON) | "{}" | Test pass rate, debt count, blockers |
| githubRepo | String? | null | e.g., "username/my-app" |
| autonomyMode | String | "semi" | full, semi, manual |
| agentTeamsEnabled | Boolean | false | — |
| prWorkflowEnabled | Boolean | false | — |
| progressScore | Int | 0 | 0-100 composite progress score |
| progressDetails | String (JSON) | "{}" | Breakdown: phases, tests, readiness scores |
| deploymentInfo | String (JSON) | "{}" | Deployment URL, provider, health endpoint |
| businessStage | String | "building" | building, pre-sale, active-sale, revenue, growth, internal |
| projectContext | String? | null | Persisted context.md content — project story, stakeholders, goals |
| completionCriteria | String? | null | Persisted done.md content — what "done" means for this project |
| badges | String (JSON) | "[]" | Array: deployed, client, testing, awaiting-review, versioned |
| themeKey | String? | null | 53.4 — per-project assistant persona (theme-pack key from lib/theme-registry.ts); null = inherit global |
| isDemo | Boolean | false | 54.5 — demo-seeded project |
| ownerUserId | String? | null | 55.2 — owner; null = operator fleet (visible to admins + local mode); owned = owner + members of orgs it's shared to (lib/project-access.ts) |
| deadline | DateTime? | null | Optional project deadline |
| lastSessionEndedAt | DateTime? | null | When last Claude session ended |
| kickoffTemplateId | Int? | null | FK to KickoffTemplate |
| lastActivityAt | DateTime | now() | — |
| lastScannedAt | DateTime | now() | — |
| createdAt | DateTime | now() | — |
| updatedAt | DateTime | auto | — |

**Relations:** lessons[], auditSnapshots[], activityEvents[], humanTasks[], dispatchOutcomes[], dispatches[], featureUsages[], featureProposals[], orgPosts[], orgShares[], kickoffTemplate?
**Indexes:** lastActivityAt, (status, lastActivityAt) — phase 31

## HumanTask
Tasks that require human action — assets, credentials, manual testing, etc.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| title | String | — | Task description |
| category | String | "other" | asset, credential, testing, deploy, review, external, other |
| priority | String | "normal" | high, normal, low |
| status | String | "pending" | pending, done |
| projectId | Int? | null | FK to Project |
| projectSlug | String? | null | Project slug for display |
| createdBy | String | "claude" | claude, user, delamain |
| createdAt | DateTime | now() | — |
| completedAt | DateTime? | null | When marked done |
| organizationId | String? | null | Phase 45 — org attribution (FK Organization) |
| ownerUserId | String? | null | Phase 45 — owner attribution (FK User, relation `HumanTaskOwner`) |

**Relations:** project?, organization?, owner?
**Indexes:** (status, priority, createdAt) — phase 31; organizationId; projectId, ownerUserId — phase 70

## KnowledgeLesson
Lessons harvested from project audits and corrections.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| title | String | — | Lesson title |
| content | String | — | Markdown content |
| category | String | — | deployment, auth, database, performance, testing, error-handling, integrations, anti-patterns, architecture, tooling |
| sourceProjectId | Int? | null | FK to Project |
| sourceFile | String? | null | File where lesson was found |
| sourcePhase | String? | null | Phase when discovered |
| tags | String (JSON) | "[]" | Array of tag strings |
| severity | String | "nice-to-know" | critical, important, nice-to-know |
| discoveredAt | DateTime | now() | — |
| verified | Boolean | false | Manually verified |
| timesReferenced | Int | 0 | Incremented on read |

**Relations:** sourceProject?

## KickoffTemplate
Templates used to generate project kickoff prompts.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| name | String | — | Template name |
| description | String | — | Brief description |
| content | String | — | Full markdown template |
| projectType | String | "web-app" | web-app, game, api, mobile, other |
| isDefault | Boolean | false | Default template flag |
| createdAt | DateTime | now() | — |
| updatedAt | DateTime | auto | — |

**Relations:** projects[]

## AuditSnapshot
Point-in-time audit results for a project.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| projectId | Int | — | FK to Project |
| phase | String | — | Phase when captured |
| auditType | String | — | test-audit, bughunt, optimize, drift-audit |
| grade | String? | null | A, B, Critical, etc. |
| findings | String (JSON) | "{}" | Structured results |
| isRead | Boolean | false | Powers unread indicators |
| capturedAt | DateTime | now() | — |

**Relations:** project

## ActivityEvent
Timeline of project events.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| projectId | Int? | null | FK to Project (null for cross-project) |
| eventType | String | — | commit, phase-complete, audit-complete, lesson-harvested, advisory-sent, project-created, blocker-detected, debt-resolved, session-complete |
| summary | String | — | Event description |
| details | String? | null | JSON details |
| createdAt | DateTime | now() | — |
| dispatchId | String? | null | 66.2 [1.0.D4] — set on cloud runner `cloud-progress` events (indexed); legacy rows carry it only in `details` |

**Relations:** project?
**Indexes:** createdAt, (projectId, createdAt) — phase 31; dispatchId — phase 66.2

## DispatchOutcome
Tracks what the Overseer recommended vs what actually happened.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| projectId | Int | — | FK to Project |
| projectSlug | String | — | Project slug |
| mode | String | — | continue, audit, investigate, custom |
| healthAtDispatch | String | — | Project health when dispatched |
| outcome | String | — | success, blocker, attention-needed, test-failure, unknown |
| signals | String (JSON) | "[]" | Escalation signal types detected |
| dispatchedAt | DateTime | — | When dispatch was issued |
| completedAt | DateTime | now() | When session ended |
| dispatchId | String? | null | Phase 23.2 — FK to Dispatch.id (unique). Links outcome to its lifecycle row |
| goalCondition | String? | null | Phase 41.2 — /goal condition composed at dispatch from the request's acceptance criteria (null for ad-hoc dispatches) |
| goalAchieved | Boolean? | null | Phase 41.2 — goal-evaluator verdict parsed from the session log; null = no verdict surfaced |
| goalReason | String? | null | Phase 41.2 — evaluator's stated reason, when the log marker carried one |
| costUsd | Float? | null | 67.3 — cloud runs: spend from the SDK result (null for local) |
| turns | Int? | null | 67.3 — cloud runs: agent turns |

**Relations:** project, dispatch?

## Dispatch (phase 23.2)
First-class lifecycle row for a Claude Code dispatch. Written at enqueue, transitioned by the dispatcher (queued → started) and the webhook (started → completed/failed), timed out by the watchdog. `idempotencyKey` is the canonical correlation handle between the dispatcher, the spawned Claude Code session (passed via `CASCADE_DISPATCH_ID` env), and the Stop-hook webhook.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | String | cuid() | Primary key |
| idempotencyKey | String | cuid() | Unique. Threaded into the spawn env as `CASCADE_DISPATCH_ID` |
| projectId | Int | — | FK to Project |
| projectSlug | String | — | Denormalized for fast lookups |
| mode | String | — | continue, audit, investigate, custom |
| customPrompt | String? | null | Set when mode = custom |
| status | String | "queued" | queued, started, completed, failed, timeout |
| prompt | String? | null | Truncated prompt snapshot |
| healthAtDispatch | String? | null | Project health when dispatched |
| expectedBy | DateTime? | null | Watchdog deadline; if exceeded, status flips to timeout |
| enqueuedAt | DateTime | now() | — |
| startedAt | DateTime? | null | Set when the spawn returns |
| completedAt | DateTime? | null | Set by the webhook |
| errorMessage | String? | null | Set on failure or timeout |
| organizationId | String? | null | Phase 45 — team attribution (FK Organization) |
| ownerUserId | String? | null | Phase 45 — owner attribution (FK User) |
| runtime | String | "local" | 52.1 — `local` (tmux, operator machine) or `cloud` (runner service) |
| runnerId | String? | null | 52.1 — which runner holds the claim; `startedAt` doubles as the lease (5-min heartbeat, 60-min stale requeue) |
| costUsd | Float? | null | 52.1 — from the SDK result message (budget stops salvaged) |
| resultBranch | String? | null | 52.4 — `cloud/<dispatch-id>-<attempt>` the runner pushed, with a `-partial` suffix for an unfinished run (null = nothing pushed) |
| resultPrUrl | String? | null | 52.5 — PR opened for resultBranch |
| attempts | Int | 0 | 67.2 — claims so far; the claim increments it; dead-lettered (failed, "Gave up after 3 attempts") at 3 |
| cancelRequested | Boolean | false | 67.2 — set by POST /api/dispatch/cloud/[id]/cancel; the runner polls it and stops the run |

**Relations:** project, outcome? (1:1 → DispatchOutcome.dispatchId), organization?, owner?
**Indexes:** (projectId, status), expectedBy, status, organizationId, ownerUserId

## ChatSession
Phase 12A.1. First-class container for conversation state. The
`workingMemory` JSON document is the canonical session-scoped store
that the Overseer reads and writes via tools (replaces the prior
"stuff-everything-in-the-system-prompt" pattern).

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | String | cuid() | Primary key |
| startedAt | DateTime | now() | UTC midnight for backfilled rows; real timestamp for newly created rows |
| closedAt | DateTime? | null | Set when the session ends; writes to a closed session throw |
| activeFlow | String? | null | "inventory_walk", "dispatch_planning", "incident_triage", or null |
| workingMemory | String | "{}" | JSON document; deep-merged via `mergeWorkingMemory` |
| compressedHistory | String? | null | Phase 12E — JSON: `{summarizedThroughMessageCount, summary}`. Cached summary of older messages |
| userId | String? | null | 66.1 — FK User (cascade). Session key = (userId, UTC day); null = local operator |

**Relations:** messages (1:N → ChatMessage)
**Indexes:** startedAt, (userId, startedAt), closedAt

## ChatMessage
Overseer conversation history, grouped by date and (going forward) by ChatSession.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| role | String | — | user, assistant |
| content | String | — | Message content |
| sessionDate | String | — | YYYY-MM-DD grouping key (legacy, kept for backfill compatibility) |
| sessionId | String? | null | Phase 12A.1 — links to ChatSession; backfill via scripts/backfill-chat-sessions.ts |
| toolCalls | String? | null | Phase 12A.1 — JSON string of structured tool invocations on assistant turns |
| userId | String? | null | 66.1 — FK User (cascade); history routes read only the viewer's rows |
| createdAt | DateTime | now() | — |

**Relations:** session (N:1 → ChatSession, optional during transition)
**Indexes:** sessionId, sessionDate, (sessionDate, createdAt) — phase 31; (userId, sessionDate, createdAt) — phase 66.1

## Reminder
Conditional alerts triggered by project state changes.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| message | String | — | Reminder text |
| conditionType | String | — | project-health, phase-complete, project-deployed, custom |
| conditionValue | String | — | e.g., "project-slug:healthy" |
| projectSlug | String? | null | Related project |
| status | String | "pending" | pending, triggered, dismissed |
| createdBy | String | "delamain" | delamain or user |
| createdAt | DateTime | now() | — |
| triggeredAt | DateTime? | null | — |
| ownerUserId | String? | null | 66.2 — FK User (cascade). null = operator reminder; a reminder may only watch projects its owner can see |

## UpstreamFeature (phase 11.1)
Vendor-agnostic catalog of upstream AI capabilities Cascade tracks.
Seeded from `knowledge/anthropic-features.md`; new entries can land via
the harvester (low-confidence) or the slash-command web-fetch path
(after human review).

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| vendor | String | "anthropic" | Defaults to anthropic; future "openai" / etc. |
| name | String | — | Unique per `(vendor, name)` |
| category | String | — | hook \| skill \| slash-command \| mcp-server \| sub-agent \| agent-team \| settings-flag \| sdk-feature \| api-feature \| memory \| other |
| description | String | — | 2-3 sentences |
| integrationRecipe | String | — | Concrete integration steps |
| source | String | "manual" | "manual" \| URL \| "harvester" |
| addedBy | String | "manual" | "manual" \| "harvester" \| "fetch" |
| confidence | Int | 100 | 0-100; harvester defaults low, curated entries 100 |
| detector | String? | null | Function name in `lib/anthropic-feature-detectors.ts` |
| discoveredAt | DateTime | now() | — |
| updatedAt | DateTime | updatedAt | — |

**Relations:** usages[] (1:N → ProjectFeatureUsage), proposals[] (1:N → FeatureProposal)

## ProjectFeatureUsage (phase 11.1)
Per-project ledger: which features are detected as in use. Derived
from the audit pass on every project filesystem; never hand-maintained.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| projectId | Int | — | FK to Project |
| featureId | Int | — | FK to UpstreamFeature |
| signal | String | — | Free-form: where the detector matched |
| detectedAt | DateTime | now() | — |

Unique constraint: `(projectId, featureId)`. Indexed on both FKs.

## FeatureProposal (phase 11.3)
Persistence for feature proposals generated by the Anthropic Feature Proposer. Each row is a Claude-drafted diff for one `(project, missing-feature)` pair. Status flows `proposed → accepted | rejected | applied` via `PATCH /api/feature-proposals/[id]`.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| projectId | Int | — | FK to Project |
| featureId | Int | — | FK to UpstreamFeature |
| diff | String | — | Claude-generated Markdown diff |
| status | String | "proposed" | proposed, accepted, rejected, applied |
| generatedAt | DateTime | now() | — |
| resolvedAt | DateTime? | null | Set when status leaves "proposed" |
| resolvedBy | String? | null | "user", "claude", or "system" |
| notes | String? | null | Free-form context |

**Relations:** project, feature
**Indexes:** projectId, featureId, status, generatedAt

## ToolCallEvent (phase 24.2)
Tool-call observability. One row per `registry.execute(...)` invocation in `runToolUseLoop`. Drives `/observability/tools` and the `get_tool_call_stats` overseer tool. The `resultUsed` column is reserved for a follow-up heuristic; defaults to true so absence-of-data doesn't penalize tools.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| sessionId | String | — | The Anthropic session id (not Cascade's ChatSession.id) |
| iteration | Int | — | Loop iteration index |
| toolName | String | — | Tool name from the registry |
| input | String | — | JSON, truncated to 4 KB |
| outputSize | Int | — | Output payload size in bytes |
| success | Boolean | — | — |
| errorMessage | String? | null | Set on failure |
| durationMs | Int | — | Wall-clock duration |
| resultUsed | Boolean? | true | Reserved; future heuristic |
| createdAt | DateTime | now() | — |

**Indexes:** (sessionId, createdAt), toolName, createdAt

## AnthropicUsageEvent (phase 23.3)
Fire-and-forget telemetry for every Anthropic API call site. Drives `/observability/cache` hit-rate visibility and guards the Phase 23.4 prompt-caching rollout against silent regressions.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | autoincrement | Primary key |
| callSite | String | — | "overseer.chat", "summarizer", "feature-proposer", "wizard", "project.chat", "briefing" |
| model | String | — | Model id used for the call |
| inputTokens | Int | — | — |
| cacheReadInputTokens | Int | 0 | — |
| cacheCreationInputTokens | Int | 0 | — |
| cacheCreation5mTokens | Int | 0 | — |
| cacheCreation1hTokens | Int | 0 | — |
| outputTokens | Int | — | — |
| durationMs | Int | — | Wall-clock duration |
| userId | String? | null | 70 — who made the call (null = local operator) |
| keySource | String | "app" | 70 — byok \| app: whose key paid |
| createdAt | DateTime | now() | — |

**Indexes:** (callSite, createdAt), createdAt, model, (userId, createdAt). **Retention:** 90 days (lib/retention.ts)

## CascadeConfig (phase 11.1)
Single-row configuration table for Cascade-wide state. Always upserted
on `id = 1`.

| Field | Type | Default | Notes |
|-------|------|---------|-------|
| id | Int | 1 | Single-row enforced |
| lastSeenClaudeCodeVersion | String? | null | Tracked by `lib/version-watcher.ts` |
| aiService | String? | null | Phase 47.1 — AI service override; null = env / default resolution (`lib/model-config.ts`) |
| chatModel | String? | null | Phase 47.1 — chat model override; null = env / default resolution (`lib/model-config.ts`) |
| updatedAt | DateTime | updatedAt | — |


## Teams & identity — REWRITTEN in 51.2/51.3 (Better Auth owns identity)
Legacy Team/Membership/Invite models are DELETED. Identity: Better Auth's
User (String cuid ids) + Session/Account/Verification. Teams: the org
plugin's Organization/Member/Invitation tables; lib/teams.ts keeps the old
seam (createTeam/inviteMember/acceptInvite; invite "token" = Invitation.id,
rotated on re-invite). Attribution: Dispatch.organizationId/ownerUserId +
HumanTask.organizationId/ownerUserId (String FKs).

## (historical — REMOVED in 1.0) Teams & identity (Phases 43.1 + 45.1)

> These models and lib/teams.ts were deleted (commit e88dfd1). Identity is Better Auth's User; teams are the org plugin's Organization/Member/Invitation (see above). Kept only as history.

### User
| Field | Type | Notes |
|-------|------|-------|
| id | Int @id autoincrement | |
| email | String @unique | |
| name | String | |
| createdAt | DateTime | |
Relations: memberships, createdTeams, sentInvites, ownedDispatches ("DispatchOwner"), ownedTasks ("HumanTaskOwner").

### Team
| Field | Type | Notes |
|-------|------|-------|
| id | Int @id | |
| name | String | |
| slug | String @unique | slugified, disambiguated on collision |
| createdById | Int → User | |
| createdAt | DateTime | |
Relations: memberships, invites, dispatches, humanTasks.

### Membership
`@@unique([userId, teamId])`, `@@index([teamId])`. role: owner | admin | member | viewer (String, default "member").

### Invite
`@@unique([teamId, email])`, `@@index([token])`. token: crypto randomBytes(24) base64url. status: pending | accepted | revoked | expired. expiresAt (7-day default TTL). acceptInvite burns the token in a $transaction.

### Dispatch / HumanTask additions (Phase 45.1)
Both gained nullable `teamId Int?` + `ownerUserId Int?` (+ relations, `@@index([teamId])`). Backward-compatible: single-user rows have null team/owner. Domain services: `lib/teams.ts`, `lib/team-activity.ts` (listTeamActivity = the unified owner-attributed feed; currently no UI consumer).

## Brain (Phase 48.4)
Repos designated as knowledge/persona stores (e.g. ~/kilroy-brain).
| Field | Type | Notes |
|-------|------|-------|
| id | Int @id | |
| name | String | |
| path | String @unique | must exist + contain .git (validated at register) |
| createdAt | DateTime | |
| lastSyncedAt | DateTime? | bumped by the Playbook write-through |
Resolution for consumers: first Brain row → KILROY_BRAIN_PATH env → null (lib/brain-registry.ts).

## UserInvite (54.1 — invite-only auth)
| Field | Type | Default | Notes |
|---|---|---|---|
| id | String cuid | — | PK |
| email | String | — | invitee (indexed, matched case-insensitively by the gate) |
| token | String cuid | — | unique; emailed link token |
| invitedById | String? | null | admin user id |
| expiresAt | DateTime | — | 7 days from creation |
| acceptedAt | DateTime? | null | stamped when consumed by user.create.before |
| createdAt | DateTime | now() | — |

User (54.1 admin plugin): + role String? ("user"/"admin"), banned Boolean?, banReason String?, banExpires DateTime?. Session: + impersonatedBy String?.

## OrgPost (54.3 — org typed feed)
| Field | Type | Default | Notes |
|---|---|---|---|
| id | String cuid | — | PK |
| organizationId | String | — | FK Organization (cascade) |
| projectId | Int? | null | optional attachment; must be OrgProjectShare'd |
| authorUserId | String | — | FK User |
| type | String | — | goal, objective, bug, test-request, note |
| title | String | — | 1-200 chars |
| body | String | "" | ≤5000 chars |
| createdAt | DateTime | now() | index (organizationId, createdAt) |

## OrgProjectShare (54.3 — project shared into an org)
| Field | Type | Default | Notes |
|---|---|---|---|
| id | String cuid | — | PK |
| organizationId | String | — | FK Organization (cascade) |
| projectId | Int | — | FK Project (cascade); unique (org, project) |
| sharedById | String | — | user id |
| createdAt | DateTime | now() | — |

User (54.2): + anthropicKeyEnc String? (BYOK, sealed by lib/crypto-box). (66.3): + chatModel String? — personal Overseer model, honored only with BYOK or for admins.

Member (66.4): unique (userId, organizationId).

## Milestone (54.4 — roadmap)
Org-scoped (`organizationId`) or personal (`ownerUserId`); exactly one set — app-level rule in `lib/boards.ts`/`/api/milestones`, no DB FK (bare ids).

| Field | Type | Default | Notes |
|---|---|---|---|
| id | String cuid | — | PK |
| organizationId | String? | null | org roadmap |
| ownerUserId | String? | null | personal roadmap |
| title | String | — | 1-200 |
| description | String | "" | ≤5000 |
| status | String | "planned" | planned, in_progress, shipped |
| targetDate | DateTime? | null | — |
| position | Float | — | fractional ordering (`positionAfter`/`positionBetween`) |
| createdAt / updatedAt | DateTime | — | — |

**Relations:** tickets[] · **Indexes:** (organizationId, position), (ownerUserId, position)

## Board (54.4 — kanban)
Same exactly-one-owner rule as Milestone. `createBoard` seeds columns Todo / In Progress / Done.

| Field | Type | Default | Notes |
|---|---|---|---|
| id | String cuid | — | PK |
| organizationId | String? | null | org board (members) |
| ownerUserId | String? | null | personal board (owner only) |
| name | String | — | 1-80 |
| createdAt | DateTime | now() | — |

**Relations:** columns[], tickets[]

## BoardColumn (54.4)
| Field | Type | Default | Notes |
|---|---|---|---|
| id | String cuid | — | PK |
| boardId | String | — | FK Board (cascade) |
| name | String | — | — |
| position | Float | — | fractional ordering |

**Relations:** board, tickets[] · **Indexes:** (boardId, position)

## Ticket (54.4)
| Field | Type | Default | Notes |
|---|---|---|---|
| id | String cuid | — | PK |
| boardId | String | — | FK Board (cascade) |
| columnId | String | — | FK BoardColumn (cascade) |
| title | String | — | 1-200 |
| description | String | "" | ≤5000 |
| position | Float | — | fractional ordering within the column |
| priority | String | "normal" | low, normal, high, urgent |
| assigneeUserId | String? | null | must be in the board's scope (owner / org member) |
| milestoneId | String? | null | FK Milestone; must be in the board's scope |
| linearIssueId | String? | null | Linear import idempotency key — unique per board `(boardId, linearIssueId)` since phase 70 |
| createdById | String | — | user id |
| createdAt / updatedAt | DateTime | — | — |

**Relations:** board, column, milestone? · **Indexes:** (columnId, position)

Organization (54.4b): + `linearKeyEnc String?` (Linear API key, sealed by lib/crypto-box); (54.5): + `isDemo Boolean`.

Project children (70): AuditSnapshot, ActivityEvent, DispatchOutcome, Dispatch, HumanTask, ProjectFeatureUsage and FeatureProposal cascade on project delete; OrgPost.projectId and KnowledgeLesson.sourceProjectId are set null. DispatchOutcome cascades with its Dispatch.

