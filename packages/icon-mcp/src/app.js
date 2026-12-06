#!/usr/bin/env node
/**
 * icon-mcp — MCP server for brand icon packs.
 *
 * Local packs live in `icons/<prefix>/<name>.svg` with metadata in
 * `data/brands/<prefix>/index.json`. The full Iconify collection catalogue is
 * kept in `data/collections.json` so an agent can discover packs that are not
 * downloaded yet and run `node scripts/sync-icons.mjs <prefix>` to add them.
 */
import { readFileSync, existsSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { budgetParam, fitList, jsonResult, resolveBudget, textPage } from "./budget.js";
import { registerPrompts } from "./prompts.js";

const PKG_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ICON_ROOT = join(PKG_ROOT, "icons");
const BRAND_ROOT = join(PKG_ROOT, "data/brands");
const CATALOGUE = JSON.parse(readFileSync(join(PKG_ROOT, "data/collections.json"), "utf8"));
const PACKS = JSON.parse(readFileSync(join(BRAND_ROOT, "index.json"), "utf8")).packs;
const PACK_BY_PREFIX = new Map(PACKS.map((pack) => [pack.prefix, pack]));
const ALIASES = JSON.parse(readFileSync(join(PKG_ROOT, "data/aliases.json"), "utf8"));

const MONO_PACKS = new Set(["simple-icons", "cib", "fa6-brands"]);
const PACK_ORDER = ["simple-icons", "logos", "cib", "fa6-brands", "skill-icons", "devicon"];
const STYLE_ORDER = {
  auto: ["simple-icons", "cib", "logos", "devicon", "skill-icons", "fa6-brands"],
  mono: ["simple-icons", "cib", "fa6-brands", "logos", "devicon", "skill-icons"],
  color: ["logos", "skill-icons", "devicon", "simple-icons", "cib", "fa6-brands"],
  wordmark: ["logos", "devicon", "cib", "simple-icons", "skill-icons", "fa6-brands"],
};

function normaliseKey(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

const BRAND_ALIASES = new Map(
  Object.entries(ALIASES.brands || {}).map(([key, targets]) => [normaliseKey(key), targets]),
);
const TAG_ALIASES = new Map(
  Object.entries(ALIASES.tags || {}).map(([key, targets]) => [normaliseKey(key), targets]),
);

function variantStyle(prefix, name, viewBox) {
  const lower = name.toLowerCase();
  if (/wordmark|logotype|logo-text/.test(lower)) return "wordmark";
  if (/(^|-)(dark)($|-)/.test(lower)) return "dark";
  if (/(^|-)(light)($|-)/.test(lower)) return "light";
  if (MONO_PACKS.has(prefix)) return "mono";
  if (viewBox) {
    const [, , width, height] = String(viewBox).split(/\s+/).map(Number);
    if (width > 0 && height > 0 && width / height >= 2.5) return "wordmark";
  }
  return "color";
}

let flatCache = null;
function flatIcons() {
  if (flatCache) return flatCache;
  flatCache = [];
  for (const prefix of PACK_ORDER) {
    const index = packIndex(prefix);
    if (!index) continue;
    for (const icon of index.icons) {
      flatCache.push({
        collection: prefix,
        name: icon.name,
        file: `icons/${prefix}/${icon.file}`,
        viewBox: icon.viewBox,
        style: variantStyle(prefix, icon.name, icon.viewBox),
        license: index.license,
        attributionRequired: index.license === "CC-BY-4.0",
      });
    }
  }
  return flatCache;
}

function candidateNames(input) {
  const raw = String(input || "").trim().toLowerCase();
  const names = new Set(raw ? [raw] : []);
  for (const target of BRAND_ALIASES.get(normaliseKey(input)) || []) names.add(String(target).toLowerCase());
  return [...names];
}

function variantBase(name) {
  return name.toLowerCase().replace(/[-_](original|plain|dark|light|wordmark|logotype|icon|mono)$/g, "");
}

function pickBest(brand, style = "auto") {
  const names = candidateNames(brand);
  if (!names.length) return null;
  const order = STYLE_ORDER[style] || STYLE_ORDER.auto;
  const rows = [];
  for (const icon of flatIcons()) {
    if (style !== "auto" && icon.style !== style) continue;
    if (style === "auto" && ["wordmark", "dark", "light"].includes(icon.style)) continue;
    const lower = icon.name.toLowerCase();
    let score = -1;
    for (const name of names) {
      if (lower === name) score = Math.min(score === -1 ? 0 : score, 0);
      else if (variantBase(lower) === name) score = score === -1 ? 1 : Math.min(score, 1);
      else if (lower.startsWith(`${name}-`) || lower.startsWith(`${name}_`)) score = score === -1 ? 2 : Math.min(score, 2);
    }
    if (score < 0) continue;
    rows.push({ icon, score, packRank: order.indexOf(icon.collection) === -1 ? 99 : order.indexOf(icon.collection) });
  }
  rows.sort((a, b) => a.score - b.score || a.packRank - b.packRank || a.icon.name.length - b.icon.name.length);
  return rows[0]?.icon || null;
}

function variantsFor(brand) {
  const names = new Set(candidateNames(brand));
  const rows = [];
  for (const icon of flatIcons()) {
    const lower = icon.name.toLowerCase();
    const matched =
      names.has(lower) ||
      names.has(variantBase(lower)) ||
      [...names].some((name) => lower.startsWith(`${name}-`) || lower.startsWith(`${name}_`));
    if (matched) rows.push(icon);
  }
  return rows.sort((a, b) => PACK_ORDER.indexOf(a.collection) - PACK_ORDER.indexOf(b.collection) || a.name.localeCompare(b.name));
}

function semanticSearch(query, { collection, style = "auto", limit = 30 } = {}) {
  const key = normaliseKey(query);
  const tagTargets = new Set(TAG_ALIASES.get(key) || []);
  const terms = new Set([String(query).trim().toLowerCase()]);
  for (const target of BRAND_ALIASES.get(key) || []) terms.add(String(target).toLowerCase());
  for (const target of tagTargets) terms.add(String(target).toLowerCase());
  const order = STYLE_ORDER[style] || STYLE_ORDER.auto;

  const rows = [];
  for (const icon of flatIcons()) {
    if (collection && icon.collection !== collection) continue;
    if (style !== "auto" && icon.style !== style) continue;
    let best = -1;
    for (const term of terms) {
      const score = rank(icon.name, term);
      if (score >= 0 && (best === -1 || score < best)) best = score;
    }
    const tagHit = tagTargets.has(icon.name);
    if (best < 0 && !tagHit) continue;
    const score = tagHit ? (best >= 0 ? Math.min(best, 2) : 2) : best;
    rows.push({ icon, score, packRank: order.indexOf(icon.collection) === -1 ? 99 : order.indexOf(icon.collection) });
  }
  rows.sort((a, b) => a.score - b.score || a.packRank - b.packRank || a.icon.name.length - b.icon.name.length);
  return rows.slice(0, limit).map(({ icon }) => ({ ...icon, tags: TAG_ALIASES.has(key) ? [key] : [] }));
}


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

function iconBytes(prefix, name) {
  const entry = iconEntry(prefix, name);
  if (!entry) return null;
  const path = join(ICON_ROOT, prefix, basename(entry.file));
  return existsSync(path) ? statSync(path).size : null;
}

/** Encoded size of an icon in the requested format (data URIs are base64, +33%). */
function encodedSize(bytes, format) {
  return format === "datauri" ? Math.ceil(bytes / 3) * 4 + 26 : bytes;
}

/**
 * Some brand SVGs are huge (up to ~650 KB). Instead of flooding the agent's
 * context, return metadata, the file path and lighter alternatives.
 */
function oversizedIcon({ collection, name, bytes, format, budget, brand }) {
  const lighter = variantsFor(brand || name)
    .filter((icon) => !(icon.collection === collection && icon.name === name))
    .map((icon) => ({ collection: icon.collection, name: icon.name, style: icon.style, bytes: iconBytes(icon.collection, icon.name) }))
    .filter((icon) => icon.bytes != null && encodedSize(icon.bytes, format) <= budget)
    .sort((a, b) => a.bytes - b.bytes)
    .slice(0, 5);
  return {
    collection,
    name,
    tooLarge: true,
    bytes,
    budget: budget,
    file: `packages/icon-mcp/icons/${collection}/${basename(iconEntry(collection, name)?.file || `${name}.svg`)}`,
    lighterAlternatives: lighter,
    hint: "SVG exceeds the output budget. Reference the file path directly, pick a lighter alternative, or call again with a larger max_chars (max 200000).",
  };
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

const json = (value, budget) => jsonResult(value, budget);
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
      offset: z.number().int().min(0).optional().describe("Skip this many results (default 0)."),
      max_chars: budgetParam,
    },
  },
  async ({ query, category, limit = 60, offset = 0, max_chars }) => {
    const needle = query ? query.toLowerCase() : null;
    const filtered = Object.entries(CATALOGUE.collections)
      .filter(([prefix, meta]) => {
        if (category && meta.category !== category) return false;
        if (!needle) return true;
        return (
          prefix.includes(needle) ||
          String(meta.name || "").toLowerCase().includes(needle) ||
          String(meta.category || "").toLowerCase().includes(needle)
        );
      });
    const rows = filtered
      .slice(offset, offset + limit)
      .map(([prefix, meta]) => ({
        prefix,
        name: meta.name,
        total: meta.total,
        category: meta.category,
        license: meta.license?.spdx || null,
        author: meta.author?.name || null,
        local: PACK_BY_PREFIX.has(prefix),
      }));
    const budget = resolveBudget(max_chars);
    const payload = fitList({ total: CATALOGUE.count, matched: filtered.length, offset, collections: rows }, "collections", { budget, offset });
    if (!payload.truncated && offset + rows.length < filtered.length) payload.nextOffset = offset + rows.length;
    return json(payload, budget);
  },
);

server.registerTool(
  "search_icons",
  {
    title: "Search icons",
    description:
      "Semantic icon search. Understands brand aliases (postgres→postgresql, tailwind→tailwindcss, vscode→visual-studio-code) and intent tags (database, cloud, auth, payment, social, devops, ai, testing). Use style=mono for currentColor icons, style=color for full-colour logos.",
    inputSchema: {
      query: z.string().describe("Brand name, alias or intent tag, e.g. postgres, tailwind, database, cloud."),
      collection: z.string().optional().describe("Pack prefix, e.g. simple-icons. Omit to search all packs."),
      style: z.enum(["auto", "mono", "color", "wordmark"]).optional().describe("Preferred icon style (default auto)."),
      limit: z.number().int().min(1).max(200).optional().describe("Maximum matches (default 30)."),
      max_chars: budgetParam,
    },
  },
  async ({ query, collection, style = "auto", limit = 30, max_chars }) => {
    const needle = String(query).trim();
    if (!needle) return text("Query must not be empty.");
    if (collection && !PACK_BY_PREFIX.has(collection)) {
      return text(`Pack "${collection}" is not downloaded. Local packs: ${PACKS.map((p) => p.prefix).join(", ")}`);
    }
    const matches = semanticSearch(needle, { collection, style, limit });
    const budget = resolveBudget(max_chars);
    const payload = fitList(
      {
        query: needle,
        collection: collection || null,
        style,
        intent: TAG_ALIASES.has(normaliseKey(needle)) ? normaliseKey(needle) : null,
        count: matches.length,
        matches,
      },
      "matches",
      { budget },
    );
    payload.count = payload.matches.length;
    return json(payload, budget);
  },
);

server.registerTool(
  "get_icon",
  {
    title: "Get one icon",
    description: "Return an icon as raw SVG, a data URI, or JSX. The icon must exist in a downloaded pack. Icons larger than the output budget return metadata, the file path and lighter alternatives instead of the body.",
    inputSchema: {
      collection: z.string().describe("Pack prefix, e.g. simple-icons."),
      name: z.string().describe("Exact icon name, e.g. github."),
      format: z.enum(["svg", "datauri", "jsx"]).optional().describe("Output format (default svg)."),
      max_chars: budgetParam,
    },
  },
  async ({ collection, name, format = "svg", max_chars }) => {
    if (!PACK_BY_PREFIX.has(collection)) {
      return text(`Pack "${collection}" is not downloaded. Local packs: ${PACKS.map((p) => p.prefix).join(", ")}`);
    }
    const bytes = iconBytes(collection, name);
    const budget = resolveBudget(max_chars);
    if (bytes != null && encodedSize(bytes, format) > budget) {
      return json(oversizedIcon({ collection, name, bytes, format, budget }));
    }
    const found = readIcon(collection, name);
    if (!found) {
      const suggestions = semanticSearch(name, { collection, limit: 5 }).map((m) => m.name);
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
      "Resolve a brand name (including aliases such as postgres, tailwind, vscode, k8s) to the best SVG plus alternatives. Use style=color for full-colour logos, style=mono for currentColor icons, style=wordmark for logo lockups.",
    inputSchema: {
      brand: z.string().describe("Brand name or alias, e.g. github, postgres, tailwind, k8s."),
      format: z.enum(["svg", "datauri", "jsx"]).optional().describe("Output format (default svg)."),
      style: z.enum(["auto", "mono", "color", "wordmark"]).optional().describe("Preferred style (default auto: mono or colour, no wordmarks)."),
      max_chars: budgetParam,
    },
  },
  async ({ brand, format = "svg", style = "auto", max_chars }) => {
    if (!String(brand).trim()) return text("Brand must not be empty.");
    const best = pickBest(brand, style);
    if (!best) {
      const hint = semanticSearch(brand, { style, limit: 5 }).map((m) => m.name);
      return text(
        `No brand icon matched "${brand}".` +
          (hint.length ? ` Similar: ${hint.join(", ")}` : " Try search_icons with an intent tag."),
      );
    }

    const budget = resolveBudget(max_chars);
    const alternatives = variantsFor(brand)
      .filter((icon) => !(icon.collection === best.collection && icon.name === best.name))
      .slice(0, 10)
      .map((icon) => ({ collection: icon.collection, name: icon.name, style: icon.style }));
    const bytes = iconBytes(best.collection, best.name);
    if (bytes != null && encodedSize(bytes, format) > budget - 2000) {
      return json({
        brand,
        style: best.style,
        license: best.license,
        attributionRequired: best.attributionRequired,
        ...oversizedIcon({ collection: best.collection, name: best.name, bytes, format, budget: budget - 2000, brand }),
        alternatives,
      });
    }

    const found = readIcon(best.collection, best.name);
    if (!found) return text(`Matched ${best.collection}/${best.name} but the SVG file is missing.`);

    const output = format === "datauri" ? toDataUri(found.svg) : format === "jsx" ? toJsx(found.svg) : found.svg;

    return json({
      brand,
      collection: best.collection,
      name: best.name,
      style: best.style,
      license: best.license,
      attributionRequired: best.attributionRequired,
      alternatives,
      [format === "svg" ? "svg" : format === "datauri" ? "dataUri" : "jsx"]: output,
    }, budget);
  },
);

server.registerTool(
  "recommend_icons",
  {
    title: "Recommend icons for an intent or stack",
    description:
      "Given an intent tag (database, cloud, auth, payment, social, devops, frontend, backend, ai, testing…) or a brand name, return the best icon per brand with style and licence. Use this to pick icons for a stack instead of guessing names.",
    inputSchema: {
      intent: z.string().describe("Intent tag, stack label or brand, e.g. database, frontend, postgres, payment."),
      style: z.enum(["auto", "mono", "color", "wordmark"]).optional().describe("Preferred style (default auto)."),
      limit: z.number().int().min(1).max(50).optional().describe("Maximum icons (default 12)."),
    },
  },
  async ({ intent, style = "auto", limit = 12 }) => {
    const key = normaliseKey(intent);
    const tag = TAG_ALIASES.get(key);

    if (tag) {
      const seen = new Set();
      const icons = [];
      for (const brand of tag) {
        const icon = pickBest(brand, style === "auto" ? "auto" : style);
        if (!icon || seen.has(icon.name)) continue;
        seen.add(icon.name);
        icons.push({ brand, ...icon });
        if (icons.length >= limit) break;
      }
      return json({
        intent,
        matchedBy: "tag",
        style,
        count: icons.length,
        icons,
        hint: "Call get_brand_kit for every variant of one brand, or get_icon for the SVG body.",
      });
    }

    const direct = pickBest(intent, style);
    if (direct) {
      return json({
        intent,
        matchedBy: "brand",
        style,
        count: 1,
        icons: [{ brand: intent, ...direct }],
        hint: "Call get_brand_kit to see all variants of this brand.",
      });
    }

    const matches = semanticSearch(intent, { style, limit });
    return json({
      intent,
      matchedBy: "search",
      style,
      count: matches.length,
      icons: matches.map((icon) => ({ brand: icon.name, ...icon })),
      hint: matches.length ? undefined : "No match. Try a broader intent such as database, cloud or frontend.",
    });
  },
);

server.registerTool(
  "get_brand_kit",
  {
    title: "Get every variant of a brand",
    description:
      "Return a brand's full kit: full-colour, monochrome, wordmark, dark and light variants across packs, with a recommended pick for UI and licence/attribution info.",
    inputSchema: {
      brand: z.string().describe("Brand name or alias, e.g. github, postgres, vscode."),
      style: z.enum(["auto", "mono", "color", "wordmark"]).optional().describe("Preferred style for the recommended pick."),
    },
  },
  async ({ brand, style = "auto" }) => {
    const variants = variantsFor(brand);
    if (!variants.length) {
      return text(`No variants found for "${brand}". Try search_icons with a shorter query.`);
    }
    const groups = { color: [], mono: [], wordmark: [], dark: [], light: [] };
    for (const icon of variants) {
      const bucket = groups[icon.style] || (groups[icon.style] = []);
      if (bucket.length < 12) bucket.push(icon);
    }
    const recommended = pickBest(brand, style) || variants[0];
    return json({
      brand,
      totalVariants: variants.length,
      recommended,
      groups,
      hint: "Use recommended for UI, groups.color for marketing pages, groups.mono when you need currentColor.",
    });
  },
);

server.registerTool(
  "build_sprite",
  {
    title: "Build an SVG sprite",
    description: "Combine up to 200 icons from one pack into a single SVG sprite with <symbol> elements. Icons that would push the sprite past the output budget are listed as deferred instead of included.",
    inputSchema: {
      collection: z.string().describe("Pack prefix."),
      names: z.array(z.string()).min(1).max(200).describe("Icon names to include."),
      max_chars: budgetParam,
    },
  },
  async ({ collection, names, max_chars }) => {
    if (!PACK_BY_PREFIX.has(collection)) {
      return text(`Pack "${collection}" is not downloaded.`);
    }
    const budget = resolveBudget(max_chars);
    const symbols = [];
    const missing = [];
    const deferred = [];
    let size = 80;
    for (const name of names) {
      const found = readIcon(collection, name);
      if (!found) {
        missing.push(name);
        continue;
      }
      const viewBox = found.svg.match(/viewBox="([^"]+)"/i)?.[1] || "0 0 24 24";
      const body = found.svg.replace(/^[\s\S]*?<svg[^>]*>/i, "").replace(/<\/svg>\s*$/i, "");
      const symbol = `<symbol id="${collection}-${name}" viewBox="${viewBox}">${body}</symbol>`;
      if (size + symbol.length > budget - 500) {
        deferred.push(name);
        continue;
      }
      size += symbol.length;
      symbols.push(symbol);
    }
    if (!symbols.length && !deferred.length) return text(`No icons found. Missing: ${missing.join(", ")}`);
    const sprite = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${symbols.join("")}</svg>`;
    const notes = [];
    if (missing.length) notes.push(`<!-- missing: ${missing.join(", ")} -->`);
    if (deferred.length) notes.push(`<!-- deferred (over ${budget} char budget): ${deferred.join(", ")} — call build_sprite again with these names or a larger max_chars -->`);
    return text(sprite + (notes.length ? `\n${notes.join("\n")}` : ""));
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
    description: "Return the contents of one bundled template file. Large files are paged to the output budget: follow nextOffset in the second content item.",
    inputSchema: {
      name: z.enum(Object.keys(TEMPLATES)).describe("Template name."),
      offset: z.number().int().min(0).optional().describe("Character offset to continue a paged template."),
      max_chars: budgetParam,
    },
  },
  async ({ name, offset = 0, max_chars }) => {
    const meta = TEMPLATES[name];
    if (!meta) return text(`Unknown template "${name}".`);
    return textPage(readFileSync(join(TEMPLATE_DIR, meta.file), "utf8"), { offset, budget: resolveBudget(max_chars) });
  },
);

  registerPrompts(server, { tags: Object.keys(ALIASES.tags || {}) });

  return server;
}
