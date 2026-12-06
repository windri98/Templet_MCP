#!/usr/bin/env node
/**
 * icon-mcp — MCP server for brand icon packs.
 *
 * Local packs live in `icons/<prefix>/<name>.svg` with metadata in
 * `data/brands/<prefix>/index.json`. The full Iconify collection catalogue is
 * kept in `data/collections.json` so an agent can discover packs that are not
 * downloaded yet and run `node scripts/sync-icons.mjs <prefix>` to add them.
 */
import { readFileSync, existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

const PKG_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ICON_ROOT = join(PKG_ROOT, "icons");
const BRAND_ROOT = join(PKG_ROOT, "data/brands");
const CATALOGUE = JSON.parse(readFileSync(join(PKG_ROOT, "data/collections.json"), "utf8"));
const PACKS = JSON.parse(readFileSync(join(BRAND_ROOT, "index.json"), "utf8")).packs;
const PACK_BY_PREFIX = new Map(PACKS.map((pack) => [pack.prefix, pack]));

const TEMPLATE_DIR = join(PKG_ROOT, "templates");
const TEMPLATES = {
  gallery: { file: "gallery.html", description: "Searchable icon gallery for every local pack." },
  sprite: { file: "sprite-example.html", description: "How to consume the sprite returned by build_sprite." },
  react: { file: "react-icon.jsx", description: "Small React component that inlines an SVG." },
  usage: { file: "USAGE.md", description: "Tool-by-tool usage notes and examples." },
};

const indexCache = new Map();

function packIndex(prefix) {
  if (!PACK_BY_PREFIX.has(prefix)) return null;
  if (!indexCache.has(prefix)) {
    indexCache.set(
      prefix,
      JSON.parse(readFileSync(join(BRAND_ROOT, prefix, "index.json"), "utf8")),
    );
  }
  return indexCache.get(prefix);
}

function iconEntry(prefix, name) {
  const index = packIndex(prefix);
  if (!index) return null;
  return index.icons.find((icon) => icon.name === name) || null;
}

function readIcon(prefix, name) {
  const entry = iconEntry(prefix, name);
  if (!entry) return null;
  const path = join(ICON_ROOT, prefix, basename(entry.file));
  if (!existsSync(path)) return null;
  return { entry, svg: readFileSync(path, "utf8") };
}

function toDataUri(svg) {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

function toJsx(svg) {
  return svg
    .replace(/<svg([^>]*)>/i, (_, attrs) => `<svg${attrs.replace(/\s(fill|stroke)-rule=/g, " $1Rule=").replace(/\sclip-rule=/g, " clipRule=").replace(/\sstroke-width=/g, " strokeWidth=").replace(/\sstroke-linecap=/g, " strokeLinecap=").replace(/\sstroke-linejoin=/g, " strokeLinejoin=").replace(/\sclass=/g, " className=")}>`)
    .replace(/<path([^>]*)\/>/g, "<path$1 />")
    .replace(/<circle([^>]*)\/>/g, "<circle$1 />")
    .replace(/<rect([^>]*)\/>/g, "<rect$1 />")
    .replace(/<g([^>]*)>/g, "<g$1>");
}

function rank(name, needle) {
  const value = name.toLowerCase();
  if (value === needle) return 0;
  if (value.startsWith(needle)) return 1;
  if (value.includes(`-${needle}`)) return 2;
  if (value.includes(needle)) return 3;
  return -1;
}

function searchPack(prefix, needle, limit) {
  const index = packIndex(prefix);
  if (!index) return [];
  return index.icons
    .map((icon) => ({ icon, score: rank(icon.name, needle) }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => a.score - b.score || a.icon.name.length - b.icon.name.length)
    .slice(0, limit)
    .map(({ icon }) => ({
      collection: prefix,
      name: icon.name,
      file: `icons/${prefix}/${icon.file}`,
      viewBox: icon.viewBox,
      license: index.license,
    }));
}

const json = (value) => ({
  content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
});
const text = (value) => ({ content: [{ type: "text", text: value }] });

export function createServer() {
  const server = new McpServer({
  name: "templet-icon-mcp",
  version: "1.0.0",
});

server.registerTool(
  "list_brand_packs",
  {
    title: "List downloaded icon packs",
    description: "List the brand packs that are available offline in this repository, with icon counts and licences.",
    inputSchema: {},
  },
  async () => json({
    source: PACKS[0]?.source || "https://api.iconify.design",
    packCount: PACKS.length,
    iconCount: PACKS.reduce((sum, pack) => sum + pack.total, 0),
    packs: PACKS,
  }),
);

server.registerTool(
  "list_collections",
  {
    title: "List Iconify collections",
    description:
      "Browse the full Iconify catalogue (289 collections). `local: true` means the pack is already downloaded; others can be added with scripts/sync-icons.mjs.",
    inputSchema: {
      query: z.string().optional().describe("Filter by collection name, prefix or category."),
      category: z.string().optional().describe("Exact category, e.g. Logos or UI 24px."),
      limit: z.number().int().min(1).max(300).optional().describe("Maximum results (default 60)."),
    },
  },
  async ({ query, category, limit = 60 }) => {
    const needle = query ? query.toLowerCase() : null;
    const rows = Object.entries(CATALOGUE.collections)
      .filter(([prefix, meta]) => {
        if (category && meta.category !== category) return false;
        if (!needle) return true;
        return (
          prefix.includes(needle) ||
          String(meta.name || "").toLowerCase().includes(needle) ||
          String(meta.category || "").toLowerCase().includes(needle)
        );
      })
      .slice(0, limit)
      .map(([prefix, meta]) => ({
        prefix,
        name: meta.name,
        total: meta.total,
        category: meta.category,
        license: meta.license?.spdx || null,
        author: meta.author?.name || null,
        local: PACK_BY_PREFIX.has(prefix),
      }));
    return json({ total: CATALOGUE.count, returned: rows.length, collections: rows });
  },
);

server.registerTool(
  "search_icons",
  {
    title: "Search icons",
    description: "Search icon names inside one pack or across every downloaded pack.",
    inputSchema: {
      query: z.string().describe("Name fragment, e.g. github, react or docker."),
      collection: z.string().optional().describe("Pack prefix, e.g. simple-icons. Omit to search all packs."),
      limit: z.number().int().min(1).max(200).optional().describe("Maximum matches (default 30)."),
    },
  },
  async ({ query, collection, limit = 30 }) => {
    const needle = String(query).trim().toLowerCase();
    if (!needle) return text("Query must not be empty.");

    if (collection) {
      if (!PACK_BY_PREFIX.has(collection)) {
        return text(`Pack "${collection}" is not downloaded. Local packs: ${PACKS.map((p) => p.prefix).join(", ")}`);
      }
      return json({ query, collection, matches: searchPack(collection, needle, limit) });
    }

    const matches = [];
    for (const pack of PACKS) {
      matches.push(...searchPack(pack.prefix, needle, limit));
      if (matches.length >= limit) break;
    }
    return json({ query, count: Math.min(matches.length, limit), matches: matches.slice(0, limit) });
  },
);

server.registerTool(
  "get_icon",
  {
    title: "Get one icon",
    description: "Return an icon as raw SVG, a data URI, or JSX. The icon must exist in a downloaded pack.",
    inputSchema: {
      collection: z.string().describe("Pack prefix, e.g. simple-icons."),
      name: z.string().describe("Exact icon name, e.g. github."),
      format: z.enum(["svg", "datauri", "jsx"]).optional().describe("Output format (default svg)."),
    },
  },
  async ({ collection, name, format = "svg" }) => {
    if (!PACK_BY_PREFIX.has(collection)) {
      return text(`Pack "${collection}" is not downloaded. Local packs: ${PACKS.map((p) => p.prefix).join(", ")}`);
    }
    const found = readIcon(collection, name);
    if (!found) {
      const suggestions = searchPack(collection, name.toLowerCase(), 5).map((m) => m.name);
      return text(
        `Icon "${name}" not found in ${collection}.` +
          (suggestions.length ? ` Similar: ${suggestions.join(", ")}` : ""),
      );
    }
    if (format === "datauri") return text(toDataUri(found.svg));
    if (format === "jsx") return text(toJsx(found.svg));
    return text(found.svg);
  },
);

server.registerTool(
  "get_brand",
  {
    title: "Find a brand icon",
    description:
      "Resolve a brand name across every pack (GitHub, Figma, Docker…), returning the best SVG plus alternatives. Handles variants such as -original and -dark.",
    inputSchema: {
      brand: z.string().describe("Brand name, e.g. github, visual studio code, cloudflare."),
      format: z.enum(["svg", "datauri", "jsx"]).optional().describe("Output format (default svg)."),
    },
  },
  async ({ brand, format = "svg" }) => {
    const needle = String(brand).toLowerCase().replace(/[^a-z0-9.+-]/g, "");
    if (!needle) return text("Brand must not be empty.");

    const order = ["simple-icons", "logos", "cib", "fa6-brands", "skill-icons", "devicon"];
    const candidates = [];
    for (const prefix of order) {
      const index = packIndex(prefix);
      if (!index) continue;
      for (const icon of index.icons) {
        const name = icon.name.toLowerCase();
        if (name === needle) candidates.push({ prefix, name: icon.name, score: 0 });
        else if (name.replace(/-(original|plain|dark|light|wordmark|icon)$/g, "") === needle) {
          candidates.push({ prefix, name: icon.name, score: 1 });
        } else if (name.startsWith(`${needle}-`)) {
          candidates.push({ prefix, name: icon.name, score: 2 });
        }
      }
    }

    if (!candidates.length) {
      return text(`No brand icon matched "${brand}". Try search_icons with a shorter query.`);
    }

    candidates.sort((a, b) => a.score - b.score || order.indexOf(a.prefix) - order.indexOf(b.prefix));
    const best = candidates[0];
    const found = readIcon(best.prefix, best.name);
    if (!found) return text(`Matched ${best.prefix}/${best.name} but the SVG file is missing.`);

    const output = format === "datauri" ? toDataUri(found.svg) : format === "jsx" ? toJsx(found.svg) : found.svg;
    const alternatives = candidates
      .slice(1, 11)
      .map((c) => `${c.prefix}/${c.name}`);

    return json({
      brand,
      collection: best.prefix,
      name: best.name,
      license: packIndex(best.prefix)?.license || null,
      alternatives,
      [format === "svg" ? "svg" : format === "datauri" ? "dataUri" : "jsx"]: output,
    });
  },
);

server.registerTool(
  "build_sprite",
  {
    title: "Build an SVG sprite",
    description: "Combine up to 200 icons from one pack into a single SVG sprite with <symbol> elements.",
    inputSchema: {
      collection: z.string().describe("Pack prefix."),
      names: z.array(z.string()).min(1).max(200).describe("Icon names to include."),
    },
  },
  async ({ collection, names }) => {
    if (!PACK_BY_PREFIX.has(collection)) {
      return text(`Pack "${collection}" is not downloaded.`);
    }
    const symbols = [];
    const missing = [];
    for (const name of names) {
      const found = readIcon(collection, name);
      if (!found) {
        missing.push(name);
        continue;
      }
      const viewBox = found.svg.match(/viewBox="([^"]+)"/i)?.[1] || "0 0 24 24";
      const body = found.svg.replace(/^[\s\S]*?<svg[^>]*>/i, "").replace(/<\/svg>\s*$/i, "");
      symbols.push(`<symbol id="${collection}-${name}" viewBox="${viewBox}">${body}</symbol>`);
    }
    if (!symbols.length) return text(`No icons found. Missing: ${missing.join(", ")}`);
    const sprite = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${symbols.join("")}</svg>`;
    return text(sprite + (missing.length ? `\n<!-- missing: ${missing.join(", ")} -->` : ""));
  },
);

server.registerTool(
  "list_templates",
  {
    title: "List bundled templates",
    description: "List the gallery, sprite and React templates shipped with this project.",
    inputSchema: {},
  },
  async () => json({
    templates: Object.entries(TEMPLATES).map(([name, meta]) => ({ name, ...meta })),
  }),
);

server.registerTool(
  "get_template",
  {
    title: "Read a bundled template",
    description: "Return the full contents of one bundled template file.",
    inputSchema: {
      name: z.enum(Object.keys(TEMPLATES)).describe("Template name."),
    },
  },
  async ({ name }) => {
    const meta = TEMPLATES[name];
    if (!meta) return text(`Unknown template "${name}".`);
    return text(readFileSync(join(TEMPLATE_DIR, meta.file), "utf8"));
  },
);

  return server;
}
