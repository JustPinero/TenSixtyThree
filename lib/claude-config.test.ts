import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

/**
 * Phase 79. The files that steer Claude Code in this repo are acted on
 * every session, so a stale line in them is a bug. These guards cover the
 * failure classes found in the 2026-12 config review. Whether the prose
 * matches the code is the drift-auditor agent's job; this file checks what
 * can be checked mechanically.
 */

const ROOT = path.resolve(__dirname, "..");

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf-8");
}

function markdownUnder(rel: string): string[] {
  const dir = path.join(ROOT, rel);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const child = `${rel}/${entry.name}`;
    if (entry.isDirectory()) return markdownUnder(child);
    return entry.name.endsWith(".md") ? [child] : [];
  });
}

/** Files Claude Code loads as instructions: always, by path, or on invoke. */
const INSTRUCTION_FILES = [
  "CLAUDE.md",
  ".claude/claude-security-guidance.md",
  ...markdownUnder(".claude/rules"),
  ...markdownUnder(".claude/skills"),
  ...markdownUnder(".claude/agents"),
];
const REFERENCE_FILES = markdownUnder("references");

describe("project hooks (.claude/settings.json)", () => {
  it("only invoke tools the repo installs", () => {
    // A hook that calls a missing package fails silently on every edit.
    const settings = JSON.parse(read(".claude/settings.json")) as {
      hooks?: Record<string, { hooks?: { command?: string }[] }[]>;
    };
    const pkg = JSON.parse(read("package.json")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const installed = new Set([
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
    ]);
    const commands = Object.values(settings.hooks ?? {})
      .flat()
      .flatMap((group) => group.hooks ?? [])
      .map((hook) => hook.command ?? "");
    expect(commands.length).toBeGreaterThan(0);

    const missing = commands.flatMap((command) =>
      [...command.matchAll(/\b(?:npx|pnpm exec|pnpm dlx)\s+([@\w./-]+)/g)]
        .map((match) => match[1])
        .filter((tool) => !installed.has(tool)),
    );
    expect(missing).toEqual([]);
  });
});

describe("security guidance (.claude/claude-security-guidance.md)", () => {
  const text = read(".claude/claude-security-guidance.md");

  it("describes the hosted Postgres app, not the retired local SQLite one", () => {
    expect(text).not.toMatch(/dev\.db/);
    expect(text).not.toMatch(/SQLite/i);
    expect(text).not.toMatch(/db push`? \(not/);
    expect(text).not.toMatch(/\/ultrareview/);
  });

  it("lists the hosted critical paths", () => {
    for (const critical of [
      "lib/project-access.ts",
      "lib/route-guard.ts",
      "lib/crypto-box.ts",
      "lib/runner/",
      "app/api/admin/ops",
    ]) {
      expect(text, critical).toContain(critical);
    }
  });

  it("leaves room under the plugin's 8 KB combined cap", () => {
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(6_000);
  });
});

describe("request skill", () => {
  it("reads its argument with $ARGUMENTS ($1 is the second argument)", () => {
    const text = read(".claude/skills/request/SKILL.md");
    expect(text).toContain("$ARGUMENTS");
    expect(text).not.toMatch(/\$1\b/);
  });
});

describe("agent-facing docs", () => {
  it("never pin a model ID (lib/model-config.ts is the one place)", () => {
    const offenders = [...INSTRUCTION_FILES, ...REFERENCE_FILES].flatMap(
      (file) =>
        (
          read(file).match(
            /claude-(?:opus|sonnet|haiku|fable|mythos)-\d[\w.-]*/g,
          ) ?? []
        ).map((id) => `${file}: ${id}`),
    );
    expect(offenders).toEqual([]);
  });

  it("only name repo paths that exist", () => {
    const TOP_LEVEL = [
      "app",
      "lib",
      "scripts",
      "prisma",
      "infra",
      "tests",
      "references",
      "requests",
      "audits",
      "knowledge",
      ".claude",
      ".github",
    ];
    // Gitignored: present on a working machine, absent in CI.
    const LOCAL_ONLY = new Set([
      ".claude/handoff.md",
      ".claude/settings.local.json",
      ".claude/sessions",
      ".claude/worktrees",
      ".claude/kilroy-channel.md",
    ]);

    const missing: string[] = [];
    for (const file of INSTRUCTION_FILES) {
      for (const match of read(file).matchAll(/`([^`\s]+)`/g)) {
        const token = match[1]
          .split(/[#:]/)[0]
          .replace(/[.,;)]+$/, "")
          .replace(/\/$/, "");
        if (/[<>*{}]/.test(token)) continue; // placeholders and globs
        if (!TOP_LEVEL.some((dir) => token.startsWith(`${dir}/`))) continue;
        if (LOCAL_ONLY.has(token)) continue;
        if (!fs.existsSync(path.join(ROOT, token)))
          missing.push(`${file}: ${token}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

describe("always-loaded context", () => {
  // `@path` in CLAUDE.md imports the whole file into every session and
  // again after each compaction. Reference docs are named with a "read
  // this when" trigger instead. To go back to importing one, add the
  // `@references/...` line and raise the byte budget below to match.
  const claude = read("CLAUDE.md");

  it("keeps CLAUDE.md within the recommended 200 lines", () => {
    expect(claude.split("\n").length).toBeLessThanOrEqual(200);
  });

  it("keeps CLAUDE.md plus its @imports under 16 KB", () => {
    const imports = [...claude.matchAll(/(?:^|\s)@([\w./-]+\.md)\b/gm)].map(
      (match) => match[1],
    );
    const bytes =
      Buffer.byteLength(claude) +
      imports.reduce(
        (sum, rel) => sum + fs.statSync(path.join(ROOT, rel)).size,
        0,
      );
    expect(bytes).toBeLessThanOrEqual(16_000);
  });
});
