#!/usr/bin/env node
/**
 * Golden tests: 10 realistic design briefs run end-to-end through both MCP
 * servers (in-process, no network, no child processes).
 *
 * For every brief:
 *   1. recommend_palette picks one of the expected presets and the expected mode.
 *   2. generate_theme agrees with recommend_palette, emits every CSS variable for
 *      both modes, and passes every contrast gate from AGENTS.md.
 *   3. recommend_icons resolves the expected brands with the requested style and
 *      licence metadata.
 *   4. Every response stays inside the output budget.
 *   5. Generated tokens match tests/golden/snapshots.json (regression guard for
 *      the colour maths). Refresh with: npm run golden -- --update
 *
 * Exit code 0 = all good, 1 = at least one failure.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer as createColorServer } from "../packages/color-mcp/src/app.js";
import { createServer as createIconServer } from "../packages/icon-mcp/src/app.js";
import { DEFAULT_BUDGET } from "../packages/color-mcp/src/budget.js";
import { TOKEN_ORDER } from "../packages/color-mcp/src/theme.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BRIEFS = JSON.parse(readFileSync(join(ROOT, "tests/golden/briefs.json"), "utf8")).briefs;
const SNAPSHOT_PATH = join(ROOT, "tests/golden/snapshots.json");
const UPDATE = process.argv.includes("--update");

let checks = 0;
let failures = 0;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function check(label, fn) {
  checks += 1;
  try {
    const detail = await fn();
    console.log(`  ok   ${label}${detail ? ` — ${detail}` : ""}`);
  } catch (error) {
    failures += 1;
    console.error(`  FAIL ${label} — ${error.message}`);
  }
}

async function connect(createServer, name) {
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await createServer().connect(serverSide);
  const client = new Client({ name: `templet-golden-${name}`, version: "1.0.0" });
  await client.connect(clientSide);
  return client;
}

function texts(result) {
  return (result?.content || []).filter((item) => item.type === "text").map((item) => item.text);
}

function withinBudget(result, label) {
  const size = texts(result).reduce((sum, text) => sum + text.length, 0);
  assert(size <= DEFAULT_BUDGET, `${label}: ${size} chars > budget ${DEFAULT_BUDGET}`);
  return size;
}

async function main() {
  const color = await connect(createColorServer, "color");
  const icon = await connect(createIconServer, "icon");
  const snapshots = existsSync(SNAPSHOT_PATH) ? JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8")) : {};
  const nextSnapshots = {};

  try {
    for (const item of BRIEFS) {
      console.log(`\n${item.id}: "${item.brief}"`);

      const recRaw = await color.callTool({ name: "recommend_palette", arguments: { brief: item.brief } });
      const rec = JSON.parse(texts(recRaw)[0]);
      await check("recommend_palette picks an expected preset", () => {
        withinBudget(recRaw, "recommend_palette");
        assert(rec.matched?.type === "preset", `matched ${rec.matched?.type}: ${rec.matched?.reason || ""}`);
        assert(item.preset.includes(rec.matched.id), `got ${rec.matched.id}, expected one of ${item.preset.join(", ")}`);
        assert(rec.mode === item.mode, `mode ${rec.mode}, expected ${item.mode}`);
        return `${rec.matched.id} (${rec.mode}, score ${rec.matched.score})`;
      });

      const genRaw = await color.callTool({ name: "generate_theme", arguments: { brief: item.brief, format: "all" } });
      const parts = texts(genRaw);
      const summary = JSON.parse(parts.at(-1));
      await check("generate_theme passes every contrast gate in both modes", () => {
        withinBudget(genRaw, "generate_theme");
        assert(summary.gatesPass === true, `failed: ${JSON.stringify(summary.gates)}`);
        assert(summary.modes.length === 2, `modes ${summary.modes.join(", ")}`);
        const def = summary.contrast[summary.defaultMode];
        assert(def["text-on-background"] >= 7, `text/bg ${def["text-on-background"]} < 7`);
        return `text/bg=${def["text-on-background"]}, primary/bg=${def["primary-on-background"]}, accent/bg=${def["accent-on-background"]}`;
      });

      await check("generate_theme agrees with recommend_palette and emits all variables", () => {
        assert(summary.matched.id === rec.matched.id, `preset drift ${summary.matched.id} != ${rec.matched.id}`);
        assert(summary.defaultMode === rec.mode, `mode drift ${summary.defaultMode} != ${rec.mode}`);
        const tokens = summary.tokens[summary.defaultMode];
        assert(tokens.background === rec.tokens.background, `background drift ${tokens.background} != ${rec.tokens.background}`);
        assert(tokens.primary === rec.tokens.primary, `primary drift ${tokens.primary} != ${rec.tokens.primary}`);
        const css = parts[summary.outputs.indexOf("css")];
        for (const key of TOKEN_ORDER) assert(css.includes(`--color-${key}:`), `css missing --color-${key}`);
        assert(css.includes('[data-theme="') && css.includes("prefers-color-scheme"), "css missing mode switch");
        assert(parts[summary.outputs.indexOf("tailwind")].includes("var(--color-primary)"), "tailwind does not reference variables");
        const tokensJson = JSON.parse(parts[summary.outputs.indexOf("tokens")]);
        assert(tokensJson[summary.defaultMode].primary.$type === "color", "tokens json not DTCG");
        return `${TOKEN_ORDER.length} vars × ${summary.modes.length} modes`;
      });

      nextSnapshots[item.id] = { preset: rec.matched.id, mode: rec.mode, tokens: summary.tokens };
      await check("tokens match snapshot", () => {
        if (UPDATE || !snapshots[item.id]) return UPDATE ? "updated" : "new snapshot written";
        const expected = JSON.stringify(snapshots[item.id]);
        const actual = JSON.stringify(nextSnapshots[item.id]);
        if (expected !== actual) {
          const diffs = [];
          for (const mode of Object.keys(nextSnapshots[item.id].tokens)) {
            for (const [key, value] of Object.entries(nextSnapshots[item.id].tokens[mode])) {
              const before = snapshots[item.id].tokens?.[mode]?.[key];
              if (before !== value) diffs.push(`${mode}.${key} ${before}→${value}`);
            }
          }
          if (snapshots[item.id].preset !== rec.matched.id) diffs.unshift(`preset ${snapshots[item.id].preset}→${rec.matched.id}`);
          throw new Error(`snapshot drift: ${diffs.slice(0, 6).join(", ")}${diffs.length > 6 ? ", …" : ""} (run npm run golden -- --update if intended)`);
        }
        return "stable";
      });

      const { intent, style, mustInclude } = item.icons;
      const iconRaw = await icon.callTool({ name: "recommend_icons", arguments: { intent, style, limit: 12 } });
      const icons = JSON.parse(texts(iconRaw)[0]);
      await check(`recommend_icons(${intent}, ${style}) resolves expected brands`, () => {
        withinBudget(iconRaw, "recommend_icons");
        assert(icons.matchedBy === "tag", `matchedBy ${icons.matchedBy}`);
        const names = icons.icons.map((entry) => entry.name);
        for (const name of mustInclude) assert(names.some((value) => value === name || value.startsWith(`${name}-`)), `missing ${name} in ${names.join(", ")}`);
        if (style !== "auto") assert(icons.icons.every((entry) => entry.style === style), `style mismatch: ${icons.icons.map((e) => e.style).join(", ")}`);
        else assert(icons.icons.every((entry) => !["wordmark", "dark", "light"].includes(entry.style)), "auto returned a wordmark/variant");
        assert(icons.icons.every((entry) => entry.license && typeof entry.attributionRequired === "boolean"), "icon without licence metadata");
        return names.slice(0, 5).join(", ");
      });
    }

    console.log("\nprompts");
    await check("both servers expose prompts that render", async () => {
      const colorPrompts = (await color.listPrompts()).prompts.map((prompt) => prompt.name);
      const iconPrompts = (await icon.listPrompts()).prompts.map((prompt) => prompt.name);
      for (const name of ["design_palette", "design_system", "fix_contrast"]) assert(colorPrompts.includes(name), `color missing ${name}`);
      for (const name of ["pick_stack_icons", "logo_wall"]) assert(iconPrompts.includes(name), `icon missing ${name}`);
      const rendered = await color.getPrompt({ name: "design_system", arguments: { brief: BRIEFS[0].brief, stack: "stripe, payment" } });
      const body = rendered.messages[0].content.text;
      assert(body.includes("generate_theme") && body.includes("recommend_icons"), "design_system prompt missing tool steps");
      return `${colorPrompts.length + iconPrompts.length} prompts`;
    });
  } finally {
    await color.close();
    await icon.close();
  }

  if (UPDATE || Object.keys(snapshots).length === 0 || Object.keys(nextSnapshots).some((id) => !snapshots[id])) {
    const merged = UPDATE ? nextSnapshots : { ...nextSnapshots, ...snapshots };
    writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(merged, null, 2)}\n`);
    console.log(`\nsnapshots written to tests/golden/snapshots.json`);
  }

  console.log(`\n${checks - failures}/${checks} golden checks passed`);
  if (failures) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
