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
    check("tools/list exposes 7 tools", () => {
      assert(tools.length === 7, `expected 7 tools, got ${tools.length}`);
      for (const name of ["list_color_groups", "get_palette", "search_colors", "get_color", "export_palette", "list_templates", "get_template"]) {
        assert(tools.includes(name), `missing tool ${name}`);
      }
      return tools.join(", ");
    });

    const groups = parseJson(await client.callTool({ name: "list_color_groups", arguments: { include_samples: true } }), "list_color_groups");
    check("list_color_groups matches data file", () => {
      assert(groups.groupCount === palettes.groupCount, `groupCount ${groups.groupCount} != ${palettes.groupCount}`);
      assert(groups.colorCount === palettes.colorCount, `colorCount ${groups.colorCount} != ${palettes.colorCount}`);
      const brown = groups.groups.find((group) => group.slug === "brown");
      assert(brown, "brown group missing");
      const expected = palettes.groups.find((group) => group.slug === "brown").count;
      assert(brown.count === expected, `brown count ${brown.count} != ${expected}`);
      return `${groups.groupCount} groups, ${groups.colorCount} colours, brown=${brown.count}`;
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

    const template = textOf(await client.callTool({ name: "get_template", arguments: { name: "tailwind" } }), "get_template");
    check("get_template(tailwind) returns a config", () => {
      assert(template.includes("module.exports"), "missing module.exports");
      assert(template.includes("brown"), "missing brown palette");
      return `${template.length} bytes`;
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
    check("tools/list exposes 8 tools", () => {
      assert(tools.length === 8, `expected 8 tools, got ${tools.length}`);
      for (const name of ["list_brand_packs", "list_collections", "search_icons", "get_icon", "get_brand", "build_sprite", "list_templates", "get_template"]) {
        assert(tools.includes(name), `missing tool ${name}`);
      }
      return tools.join(", ");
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

    const sprite = textOf(await client.callTool({ name: "build_sprite", arguments: { collection: "simple-icons", names: ["github", "docker"] } }), "build_sprite");
    check("build_sprite combines icons", () => {
      assert(sprite.includes("<symbol id=\"simple-icons-github\""), "missing github symbol");
      assert(sprite.includes("<symbol id=\"simple-icons-docker\""), "missing docker symbol");
      return `${sprite.length} bytes`;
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
      assert(Array.isArray(list.result?.tools) && list.result.tools.length >= 7, "missing tools");
      return `${list.result.tools.length} tools`;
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
