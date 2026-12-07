/**
 * Phase 51.4 — env manifest + hosted validation.
 * AC1 from requests/phase-51-hosted/51.4-railway-deploy.md.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ENV_MANIFEST, validateHostedEnv, validateRunnerEnv } from "./env-manifest";

/** Minimal complete hosted environment. */
function fullHostedEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const spec of ENV_MANIFEST) {
    if (spec.scope === "hosted-required") env[spec.name] = "set";
  }
  env.AUTH_REQUIRED = "true";
  return env;
}

describe("AC1 — validateHostedEnv", () => {
  it("passes with every hosted-required var present", () => {
    const result = validateHostedEnv(fullHostedEnv());
    expect(result.ok).toBe(true);
    expect(result.missing).toEqual([]);
  });

  it("reports each missing hosted-required var by name", () => {
    for (const spec of ENV_MANIFEST) {
      if (spec.scope !== "hosted-required") continue;
      const env = fullHostedEnv();
      delete env[spec.name];
      const result = validateHostedEnv(env);
      expect(result.ok).toBe(false);
      expect(result.missing).toContain(spec.name);
    }
  });

  it("treats empty string as missing", () => {
    const env = fullHostedEnv();
    env.DATABASE_URL = "";
    const result = validateHostedEnv(env);
    expect(result.ok).toBe(false);
    expect(result.missing).toContain("DATABASE_URL");
  });

  it("never requires local-only vars", () => {
    const result = validateHostedEnv(fullHostedEnv());
    const localOnly = ENV_MANIFEST.filter((s) => s.scope === "local-only").map(
      (s) => s.name,
    );
    expect(localOnly.length).toBeGreaterThan(0);
    for (const name of localOnly) {
      expect(result.missing).not.toContain(name);
    }
  });

  it("warns (does not fail) when AUTH_REQUIRED is not 'true'", () => {
    const env = fullHostedEnv();
    env.AUTH_REQUIRED = "false";
    const result = validateHostedEnv(env);
    expect(result.ok).toBe(true);
    expect(result.warnings.some((w) => w.includes("AUTH_REQUIRED"))).toBe(true);
  });

  it("covers every env var the code reads (scanned, not hand-listed)", () => {
    const roots = ["app", "lib", "scripts", "middleware.ts", "instrumentation.ts"];
    const read = new Set<string>();
    const walk = (p: string) => {
      if (!fs.existsSync(p)) return;
      const st = fs.statSync(p);
      if (st.isDirectory()) {
        if (/node_modules|generated/.test(p)) return;
        for (const e of fs.readdirSync(p)) walk(path.join(p, e));
      } else if (/\.(ts|tsx)$/.test(p) && !/\.test\.tsx?$/.test(p)) {
        for (const m of fs.readFileSync(p, "utf8").matchAll(/process\.env\.([A-Z_0-9]+)/g)) {
          read.add(m[1]);
        }
      }
    };
    for (const r of roots) walk(path.resolve(__dirname, "..", r));
    const declared = new Set(ENV_MANIFEST.map((s) => s.name));
    const undeclared = [...read].filter((n) => !declared.has(n)).sort();
    expect(undeclared).toEqual([]);
  });

  it("runner env: required vars are enforced (65.5)", () => {
    expect(validateRunnerEnv({}).ok).toBe(false);
    expect(validateRunnerEnv({}).missing).toEqual(
      expect.arrayContaining(["DATABASE_URL", "ENCRYPTION_KEY"]),
    );
    expect(
      validateRunnerEnv({ DATABASE_URL: "x", ENCRYPTION_KEY: "y" }).ok,
    ).toBe(true);
  });

  it("every manifest entry has a non-empty description", () => {
    for (const spec of ENV_MANIFEST) {
      expect(spec.description.trim().length, spec.name).toBeGreaterThan(0);
    }
  });

  it("58.2 — every variable in .env.example has a manifest entry and scope", async () => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const example = readFileSync(path.resolve(__dirname, "..", ".env.example"), "utf8");
    const names = [...example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    const known = new Set(ENV_MANIFEST.map((v) => v.name));
    expect(names.filter((n) => !known.has(n))).toEqual([]);
  });

  it("58.2 — operator-only tooling vars are scoped ops-only", () => {
    expect(ENV_MANIFEST.find((v) => v.name === "CLOUDFLARE_API_TOKEN")?.scope).toBe("ops-only");
  });

  // 79 — the reference doc drifted from the manifest (four variables and
  // every runner scope were missing). CLAUDE.md sends sessions to the doc,
  // so it is pinned to the manifest in both directions.
  describe("79 — references/env-vars.md matches the manifest", () => {
    const doc = fs.readFileSync(
      path.resolve(__dirname, "..", "references", "env-vars.md"),
      "utf8",
    );
    const rows = [...doc.matchAll(/^\| `([A-Z][A-Z0-9_]*)` \| ([^|]+) \|/gm)].map((m) => ({
      name: m[1],
      second: m[2].trim(),
    }));
    const byName = new Map(ENV_MANIFEST.map((v) => [v.name, v]));

    it("has a table row for every manifest variable", () => {
      const documented = new Set(rows.map((r) => r.name));
      const missing = ENV_MANIFEST.map((v) => v.name).filter((n) => !documented.has(n));
      expect(missing).toEqual([]);
    });

    it("documents no variable the manifest does not declare", () => {
      expect(rows.map((r) => r.name).filter((n) => !byName.has(n))).toEqual([]);
    });

    it("gives each variable the manifest's scope", () => {
      const wrong = rows
        .filter((r) => byName.has(r.name) && byName.get(r.name)?.scope !== r.second)
        .map((r) => `${r.name}: doc says "${r.second}", manifest says "${byName.get(r.name)?.scope}"`);
      expect(wrong).toEqual([]);
    });
  });
});

