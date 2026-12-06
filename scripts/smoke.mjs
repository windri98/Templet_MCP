#!/usr/bin/env node
/**
 * End-to-end smoke test for both MCP servers.
 *
 *   1. stdio  — launch each server like an MCP client would, list tools, call a
 *               few important tools and validate the JSON payloads.
 *   2. http   — boot the Streamable HTTP entry point, hit /healthz and send an
 *               MCP `initialize` + `tools/list` over POST /mcp.
 *
 * Usage: node scripts/smoke.mjs [--stdio] [--http]
 * Exit code 0 = all good, 1 = at least one failure.
 */
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const runStdio = args.size === 0 || args.has("--stdio");
const runHttp = args.size === 0 || args.has("--http");

const palettes = JSON.parse(readFileSync(join(ROOT, "packages/color-mcp/data/palettes.json"), "utf8"));
const brands = JSON.parse(readFileSync(join(ROOT, "packages/icon-mcp/data/brands/index.json"), "utf8"));

let failures = 0;
let checks = 0;

function check(label, fn) {
  checks += 1;
  try {
    const detail = fn();
    console.log(`  ok   ${label}${detail ? ` — ${detail}` : ""}`);
  } catch (error) {
    failures += 1;
    console.error(`  FAIL ${label} — ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function parseJson(result, label) {
  const text = result?.content?.find((item) => item.type === "text")?.text;
  assert(typeof text === "string", `${label}: no text content`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label}: response is not JSON`);
  }
}

function textOf(result, label) {
  const text = result?.content?.find((item) => item.type === "text")?.text;
  assert(typeof text === "string" && text.length > 0, `${label}: empty text content`);
  return text;
}

async function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}: timed out after ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function connectStdio(entry, name) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entry],
    cwd: ROOT,
    stderr: "pipe",
  });
  const client = new Client({ name: `templet-smoke-${name}`, version: "1.0.0" }, { capabilities: {} });
  await withTimeout(client.connect(transport), 20000, `${name} connect`);
  return client;
}

async function testColorStdio() {
  console.log("\ncolor-mcp (stdio)");
  const client = await connectStdio(join(ROOT, "packages/color-mcp/src/server.js"), "color");
  try {
    const tools = (await client.listTools()).tools.map((tool) => tool.name);
    check("tools/list exposes 15 tools", () => {
      assert(tools.length === 15, `expected 15 tools, got ${tools.length}`);
      for (const name of ["list_color_groups", "get_palette", "search_colors", "get_color", "list_presets", "recommend_palette", "generate_theme", "build_harmony", "check_contrast", "export_palette", "list_templates", "get_template", "list_colorhunt_tags", "browse_colorhunt", "get_colorhunt_palette"]) {
        assert(tools.includes(name), `missing tool ${name}`);
      }
      return tools.join(", ");
    });

    const prompts = (await client.listPrompts()).prompts.map((prompt) => prompt.name);
    check("prompts/list exposes 3 prompts", () => {
      assert(prompts.length === 3, `expected 3 prompts, got ${prompts.length}`);
      for (const name of ["design_palette", "design_system", "fix_contrast"]) {
        assert(prompts.includes(name), `missing prompt ${name}`);
      }
      return prompts.join(", ");
    });

    const promptRes = await client.getPrompt({ name: "design_palette", arguments: { brief: "warm coffee shop" } });
    check("prompts/get(design_palette) renders workflow", () => {
      const body = promptRes.messages?.[0]?.content?.text || "";
      assert(body.includes("recommend_palette") && body.includes("generate_theme"), "missing tool guidance");
      return `${body.length} chars`;
    });

    const groups = parseJson(await client.callTool({ name: "list_color_groups", arguments: { include_samples: true } }), "list_color_groups");
    check("list_color_groups matches data file", () => {
      assert(groups.groupCount === palettes.groupCount, `groupCount ${groups.groupCount} != ${palettes.groupCount}`);
      assert(groups.colorCount === palettes.colorCount, `colorCount ${groups.colorCount} != ${palettes.colorCount}`);
      assert(groups.uniqueHexCount === 984, `uniqueHexCount ${groups.uniqueHexCount} != 984`);
      const brown = groups.groups.find((group) => group.slug === "brown");
      assert(brown, "brown group missing");
      const expected = palettes.groups.find((group) => group.slug === "brown").count;
      assert(brown.count === expected, `brown count ${brown.count} != ${expected}`);
      return `${groups.groupCount} groups, ${groups.colorCount} colours (${groups.uniqueHexCount} unique), brown=${brown.count}`;
    });

    const brown = parseJson(await client.callTool({ name: "get_palette", arguments: { group: "brown" } }), "get_palette");
    check("get_palette(brown) returns every brown", () => {
      const expected = palettes.groups.find((group) => group.slug === "brown").count;
      assert(brown.slug === "brown", `slug ${brown.slug}`);
      assert(brown.colors.length === expected, `returned ${brown.colors.length}, expected ${expected}`);
      assert(brown.colors.every((colour) => /^#[0-9a-f]{6}$/.test(colour.hex)), "invalid hex value");
      return `${brown.colors.length} colours`;
    });

    const search = parseJson(await client.callTool({ name: "search_colors", arguments: { query: "saddle" } }), "search_colors");
    check("search_colors(saddle) finds Saddle Brown", () => {
      const hit = search.matches.find((match) => match.name.toLowerCase() === "saddle brown");
      assert(hit, "Saddle Brown not found");
      assert(hit.hex === "#8b4513", `unexpected hex ${hit.hex}`);
      return `${hit.name} ${hit.hex}`;
    });

    const lookup = parseJson(await client.callTool({ name: "get_color", arguments: { value: "#a52a2a" } }), "get_color");
    check("get_color(#a52a2a) resolves to Brown", () => {
      assert(lookup.matches.some((match) => match.name === "Brown" && match.group === "brown"), "Brown not resolved");
      return `group=${lookup.matches[0].group}`;
    });

    const css = textOf(await client.callTool({ name: "export_palette", arguments: { group: "brown", format: "css" } }), "export_palette");
    check("export_palette(brown, css) emits custom properties", () => {
      assert(css.includes("--brown-brown: #a52a2a;"), "missing --brown-brown");
      assert(css.includes("--brown-bisque: #ffe4c4;"), "missing --brown-bisque");
      return `${css.split("\n").length} lines`;
    });

    const deduped = parseJson(await client.callTool({ name: "search_colors", arguments: { query: "salmon" } }), "search_colors dedupe");
    check("search_colors deduplicates hex by default", () => {
      const hexes = deduped.matches.map((match) => match.hex);
      assert(new Set(hexes).size === hexes.length, "duplicate hex returned");
      const lightSalmon = deduped.matches.find((match) => match.hex === "#ffa07a");
      assert(lightSalmon && Array.isArray(lightSalmon.aliases) && lightSalmon.aliases.length > 0, "missing aliases on deduped colour");
      return `${deduped.count} unique matches`;
    });

    const templateRes = await client.callTool({ name: "get_template", arguments: { name: "tailwind" } });
    const template = textOf(templateRes, "get_template");
    check("get_template(tailwind) pages large files within budget", () => {
      assert(template.includes("module.exports"), "missing module.exports");
      assert(templateRes.content.length === 2, `expected 2 content parts for paged template, got ${templateRes.content.length}`);
      const meta = JSON.parse(templateRes.content[1].text);
      assert(meta.truncated === true && meta.nextOffset > 0, "expected truncated paging metadata");
      return `${template.length}/${meta.totalChars} chars (nextOffset=${meta.nextOffset})`;
    });

    const presets = parseJson(await client.callTool({ name: "list_presets", arguments: {} }), "list_presets");
    check("list_presets exposes curated themes", () => {
      assert(presets.total === 20, `expected 20 presets, got ${presets.total}`);
      assert(presets.presets.some((preset) => preset.id === "coffee-earthy"), "coffee-earthy missing");
      return `${presets.total} presets`;
    });

    const brief = parseJson(await client.callTool({ name: "recommend_palette", arguments: { brief: "coffee shop landing page, warm and cozy" } }), "recommend_palette");
    check("recommend_palette maps a brief to a preset", () => {
      assert(brief.matched?.type === "preset", `expected preset match, got ${brief.matched?.type}`);
      assert(brief.matched.id === "coffee-earthy", `unexpected preset ${brief.matched.id}`);
      assert(brief.contrast.textOnBackground.ratio >= 7, "text contrast below AAA");
      assert(brief.contrast.primaryOnBackground.ratio >= 4.5, "primary contrast below AA");
      return `${brief.matched.id}, text/bg=${brief.contrast.textOnBackground.ratio}`;
    });

    const custom = parseJson(await client.callTool({ name: "recommend_palette", arguments: { base_color: "#0f4c81", mode: "dark" } }), "recommend_palette custom");
    check("recommend_palette builds a dark theme from a hex", () => {
      assert(custom.mode === "dark", `mode ${custom.mode}`);
      assert(custom.tokens.primary, "missing primary token");
      return `${custom.tokens.background} / ${custom.tokens.primary}`;
    });

    const harmony = parseJson(await client.callTool({ name: "build_harmony", arguments: { hex: "#8b5e34", scheme: "triadic" } }), "build_harmony");
    check("build_harmony returns a triadic set", () => {
      assert(harmony.colors.length === 3, `expected 3 colours, got ${harmony.colors.length}`);
      assert(harmony.colors.every((colour) => /^#[0-9a-f]{6}$/.test(colour.hex)), "invalid harmony hex");
      return harmony.colors.map((colour) => colour.hex).join(" ");
    });

    const failing = parseJson(await client.callTool({ name: "check_contrast", arguments: { foreground: "#9aa0a6", background: "#ffffff" } }), "check_contrast");
    check("check_contrast rejects low contrast and suggests a fix", () => {
      assert(failing.pass === false, "expected a failing ratio");
      assert(failing.suggestion.ratio >= 4.5, `suggestion ratio ${failing.suggestion.ratio}`);
      return `${failing.ratio} → ${failing.suggestion.hex} (${failing.suggestion.ratio})`;
    });

    const themedRes = await client.callTool({ name: "generate_theme", arguments: { brief: "coffee shop landing page, warm and cozy", format: "css" } });
    check("generate_theme emits ready-to-paste CSS variables + passing gates", () => {
      assert(themedRes.content.length === 2, `expected 2 content items, got ${themedRes.content.length}`);
      const cssBody = themedRes.content[0].text;
      const summary = JSON.parse(themedRes.content[1].text);
      assert(cssBody.includes("--color-primary:") && cssBody.includes('[data-theme="dark"]'), "missing CSS variables or dark block");
      assert(summary.gatesPass === true, `gates failed: ${JSON.stringify(summary.gates)}`);
      return `${summary.matched.id}, gatesPass=${summary.gatesPass}`;
    });

    const tagged = parseJson(await client.callTool({ name: "search_colors", arguments: { tag: "warm", limit: 5 } }), "search_colors tag");
    check("search_colors filters by semantic tag", () => {
      assert(tagged.count === 5, `expected 5 results, got ${tagged.count}`);
      assert(tagged.matches.every((colour) => colour.tags.includes("warm")), "non-warm colour returned");
      return `${tagged.matches.length} warm colours`;
    });

    const chTags = parseJson(await client.callTool({ name: "list_colorhunt_tags", arguments: {} }), "list_colorhunt_tags");
    check("list_colorhunt_tags exposes 49 Color Hunt tags", () => {
      assert(chTags.colorTags.length === 18, `expected 18 colorTags, got ${chTags.colorTags.length}`);
      assert(chTags.collectionTags.length === 31, `expected 31 collectionTags, got ${chTags.collectionTags.length}`);
      assert(chTags.paletteCount > 0, "paletteCount must be > 0");
      return `${chTags.paletteCount} palettes across 49 tags`;
    });

    const chBrowse = parseJson(await client.callTool({ name: "browse_colorhunt", arguments: { sort: "popular", tags: "pastel", limit: 5 } }), "browse_colorhunt");
    check("browse_colorhunt filters 4-colour palettes by tag", () => {
      assert(chBrowse.count === 5, `expected 5 palettes, got ${chBrowse.count}`);
      assert(chBrowse.palettes.every((p) => p.colors.length === 4 && p.tags.includes("pastel")), "invalid palette or missing pastel tag");
      return `${chBrowse.total} pastel palettes (top likes=${chBrowse.palettes[0].likes})`;
    });

    const topCode = chBrowse.palettes[0].code;
    const chDetail = parseJson(await client.callTool({ name: "get_colorhunt_palette", arguments: { code: topCode } }), "get_colorhunt_palette");
    check("get_colorhunt_palette returns 4 colours + contrast pairs", () => {
      assert(chDetail.code === topCode && chDetail.colors.length === 4, "invalid palette detail");
      assert(chDetail.contrastPairs.length === 6, `expected 6 contrast pairs, got ${chDetail.contrastPairs.length}`);
      assert(chDetail.css.includes("--palette-1:"), "missing CSS variables");
      return `${topCode} (${chDetail.suggestedTheme.mode})`;
    });

    const chThemeRes = await client.callTool({ name: "generate_theme", arguments: { palette_code: topCode, format: "css" } });
    check("generate_theme(palette_code) converts Color Hunt palette to contrast-safe theme", () => {
      const summary = JSON.parse(chThemeRes.content[1].text);
      assert(summary.matched?.type === "colorhunt" && summary.matched.code === topCode, "palette_code not matched");
      assert(summary.gatesPass === true, `gates failed: ${JSON.stringify(summary.gates)}`);
      return `colorhunt:${topCode}, gatesPass=${summary.gatesPass}`;
    });
  } finally {
    await client.close();
  }
}

async function testIconStdio() {
  console.log("\nicon-mcp (stdio)");
  const client = await connectStdio(join(ROOT, "packages/icon-mcp/src/server.js"), "icon");
  try {
    const tools = (await client.listTools()).tools.map((tool) => tool.name);
    check("tools/list exposes 10 tools", () => {
      assert(tools.length === 10, `expected 10 tools, got ${tools.length}`);
      for (const name of ["list_brand_packs", "list_collections", "search_icons", "get_icon", "get_brand", "get_brand_kit", "recommend_icons", "build_sprite", "list_templates", "get_template"]) {
        assert(tools.includes(name), `missing tool ${name}`);
      }
      return tools.join(", ");
    });

    const prompts = (await client.listPrompts()).prompts.map((prompt) => prompt.name);
    check("prompts/list exposes 2 prompts", () => {
      assert(prompts.length === 2, `expected 2 prompts, got ${prompts.length}`);
      for (const name of ["pick_stack_icons", "logo_wall"]) {
        assert(prompts.includes(name), `missing prompt ${name}`);
      }
      return prompts.join(", ");
    });

    const promptRes = await client.getPrompt({ name: "pick_stack_icons", arguments: { stack: "postgres, docker", usage: "ui" } });
    check("prompts/get(pick_stack_icons) renders workflow", () => {
      const body = promptRes.messages?.[0]?.content?.text || "";
      assert(body.includes("get_brand") && body.includes("mono"), "missing icon guidance");
      return `${body.length} chars`;
    });

    const packs = parseJson(await client.callTool({ name: "list_brand_packs", arguments: {} }), "list_brand_packs");
    check("list_brand_packs matches data file", () => {
      assert(packs.packCount === brands.packCount, `packCount ${packs.packCount} != ${brands.packCount}`);
      assert(packs.iconCount === brands.iconCount, `iconCount ${packs.iconCount} != ${brands.iconCount}`);
      assert(packs.packs.every((pack) => pack.license), "pack without licence");
      return `${packs.packCount} packs, ${packs.iconCount} icons`;
    });

    const search = parseJson(await client.callTool({ name: "search_icons", arguments: { query: "github", collection: "simple-icons" } }), "search_icons");
    check("search_icons(github) finds simple-icons/github", () => {
      assert(search.matches.some((match) => match.name === "github"), "github not found");
      return `${search.matches.length} matches`;
    });

    const svg = textOf(await client.callTool({ name: "get_icon", arguments: { collection: "simple-icons", name: "github" } }), "get_icon");
    check("get_icon(simple-icons/github) returns SVG", () => {
      assert(svg.trimStart().startsWith("<svg"), "not an SVG");
      assert(svg.includes("</svg>"), "unterminated SVG");
      return `${svg.length} bytes`;
    });

    const brand = parseJson(await client.callTool({ name: "get_brand", arguments: { brand: "figma" } }), "get_brand");
    check("get_brand(figma) resolves an SVG", () => {
      assert(brand.collection && brand.name, "missing collection/name");
      assert(typeof brand.svg === "string" && brand.svg.includes("<svg"), "missing svg");
      return `${brand.collection}/${brand.name}`;
    });

    const aliasPostgres = parseJson(await client.callTool({ name: "get_brand", arguments: { brand: "postgres" } }), "get_brand postgres");
    check("get_brand resolves postgres → postgresql", () => {
      assert(aliasPostgres.name === "postgresql", `resolved ${aliasPostgres.name}`);
      assert(aliasPostgres.alternatives.length > 0, "no alternatives");
      return `${aliasPostgres.collection}/${aliasPostgres.name}`;
    });

    const aliasTailwind = parseJson(await client.callTool({ name: "get_brand", arguments: { brand: "tailwind" } }), "get_brand tailwind");
    check("get_brand resolves tailwind → tailwindcss", () => {
      assert(aliasTailwind.name === "tailwindcss", `resolved ${aliasTailwind.name}`);
      return `${aliasTailwind.collection}/${aliasTailwind.name}`;
    });

    const colored = parseJson(await client.callTool({ name: "get_brand", arguments: { brand: "vscode", style: "color" } }), "get_brand vscode color");
    check("get_brand(style=color) returns a colour variant", () => {
      assert(colored.style === "color", `style ${colored.style}`);
      assert(colored.name.includes("visual-studio-code") || colored.name === "vscode", `name ${colored.name}`);
      return `${colored.collection}/${colored.name}`;
    });

    const recommended = parseJson(await client.callTool({ name: "recommend_icons", arguments: { intent: "database", limit: 6 } }), "recommend_icons");
    check("recommend_icons(database) returns a stack", () => {
      assert(recommended.matchedBy === "tag", `matchedBy ${recommended.matchedBy}`);
      assert(recommended.count >= 5, `only ${recommended.count} icons`);
      const names = recommended.icons.map((icon) => icon.name);
      assert(names.includes("postgresql") && names.includes("mysql"), `unexpected set: ${names.join(", ")}`);
      return names.slice(0, 6).join(", ");
    });

    const semsearch = parseJson(await client.callTool({ name: "search_icons", arguments: { query: "database", limit: 6 } }), "search_icons semantic");
    check("search_icons understands intent tags", () => {
      assert(semsearch.intent === "database", `intent ${semsearch.intent}`);
      assert(semsearch.matches.some((match) => ["postgresql", "mysql", "redis"].includes(match.name)), "no database icon found");
      return `${semsearch.count} matches`;
    });

    const kit = parseJson(await client.callTool({ name: "get_brand_kit", arguments: { brand: "github" } }), "get_brand_kit");
    check("get_brand_kit groups variants", () => {
      assert(kit.totalVariants > 2, `only ${kit.totalVariants} variants`);
      assert(kit.recommended, "missing recommended icon");
      assert(kit.groups.color.length > 0 && kit.groups.mono.length > 0, "missing colour or mono group");
      return `${kit.totalVariants} variants`;
    });

    const sprite = textOf(await client.callTool({ name: "build_sprite", arguments: { collection: "simple-icons", names: ["github", "docker"] } }), "build_sprite");
    check("build_sprite combines icons", () => {
      assert(sprite.includes("<symbol id=\"simple-icons-github\""), "missing github symbol");
      assert(sprite.includes("<symbol id=\"simple-icons-docker\""), "missing docker symbol");
      return `${sprite.length} bytes`;
    });

    const oversized = parseJson(await client.callTool({ name: "get_icon", arguments: { collection: "logos", name: "kimi-icon" } }), "get_icon oversized");
    check("get_icon guards oversized SVG against output budget", () => {
      assert(oversized.tooLarge === true, "expected tooLarge=true");
      assert(oversized.bytes > 24000, `unexpected bytes ${oversized.bytes}`);
      return `${oversized.bytes} bytes guarded`;
    });

    const collections = parseJson(await client.callTool({ name: "list_collections", arguments: { query: "logos" } }), "list_collections");
    check("list_collections marks local packs", () => {
      const local = collections.collections.find((collection) => collection.prefix === "logos");
      assert(local?.local === true, "logos not marked local");
      return `${collections.total} total collections`;
    });
  } finally {
    await client.close();
  }
}

function waitForLine(child, match, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`server did not start within ${timeoutMs} ms`));
    }, timeoutMs);
    const onData = (chunk) => {
      buffer += chunk.toString();
      if (buffer.includes(match)) {
        cleanup();
        resolve();
      }
    };
    const onExit = (code) => {
      cleanup();
      reject(new Error(`server exited early with code ${code}`));
    };
    const cleanup = () => {
      clearTimeout(timer);
      child.stdout.off("data", onData);
      child.off("exit", onExit);
    };
    child.stdout.on("data", onData);
    child.on("exit", onExit);
  });
}

async function rpc(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  assert(response.ok, `HTTP ${response.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

async function testHttp(entry, name, port) {
  console.log(`\n${name} (http)`);
  const child = spawn(process.execPath, [entry], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });

  try {
    await withTimeout(waitForLine(child, "listening on"), 20000, `${name} startup`);

    const health = await fetch(`http://127.0.0.1:${port}/healthz`).then((response) => response.json());
    check("GET /healthz", () => {
      assert(health.ok === true, "health check failed");
      return health.name;
    });

    const init = await rpc(`http://127.0.0.1:${port}/mcp`, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "smoke", version: "1.0.0" },
      },
    });
    check("POST /mcp initialize", () => {
      assert(init.result?.serverInfo?.name, "missing serverInfo");
      return init.result.serverInfo.name;
    });

    const list = await rpc(`http://127.0.0.1:${port}/mcp`, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    check("POST /mcp tools/list", () => {
      assert(Array.isArray(list.result?.tools) && list.result.tools.length >= 10, "missing tools");
      return `${list.result.tools.length} tools`;
    });

    const promptsList = await rpc(`http://127.0.0.1:${port}/mcp`, { jsonrpc: "2.0", id: 3, method: "prompts/list", params: {} });
    check("POST /mcp prompts/list", () => {
      assert(Array.isArray(promptsList.result?.prompts) && promptsList.result.prompts.length >= 2, "missing prompts");
      return `${promptsList.result.prompts.length} prompts`;
    });

    const missing = await fetch(`http://127.0.0.1:${port}/nope`);
    check("unknown path returns 404", () => {
      assert(missing.status === 404, `expected 404, got ${missing.status}`);
      return "404";
    });
  } catch (error) {
    failures += 1;
    checks += 1;
    console.error(`  FAIL http server — ${error.message}${stderr ? `\n${stderr.trim()}` : ""}`);
  } finally {
    child.kill("SIGTERM");
  }
}

async function main() {
  if (runStdio) {
    await testColorStdio();
    await testIconStdio();
  }
  if (runHttp) {
    await testHttp(join(ROOT, "packages/color-mcp/src/http.js"), "color-mcp", 17330);
    await testHttp(join(ROOT, "packages/icon-mcp/src/http.js"), "icon-mcp", 17331);
  }

  console.log(`\n${checks - failures}/${checks} checks passed`);
  if (failures) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
