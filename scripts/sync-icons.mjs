#!/usr/bin/env node
/**
 * Download a curated set of brand icon packs from the public Iconify API.
 *
 * Each pack is stored twice:
 *   icons/<prefix>/<name>.svg              ready-to-use SVG files
 *   data/brands/<prefix>/index.json        metadata + names for MCP search
 *
 * Usage: node scripts/sync-icons.mjs
 */
import { mkdir, writeFile, rm, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ICON_ROOT = join(ROOT, "packages/icon-mcp/icons");
const BRAND_ROOT = join(ROOT, "packages/icon-mcp/data/brands");
const DATA_ROOT = join(ROOT, "packages/icon-mcp/data");

const PACKS = [
  { prefix: "simple-icons", label: "Simple Icons", role: "brand" },
  { prefix: "logos", label: "SVG Logos", role: "brand" },
  { prefix: "cib", label: "CoreUI Brands", role: "brand" },
  { prefix: "skill-icons", label: "Skill Icons", role: "brand" },
  { prefix: "devicon", label: "Devicon", role: "brand" },
  { prefix: "fa6-brands", label: "Font Awesome 6 Brands", role: "brand" },
].filter((pack) => process.argv.length < 3 || process.argv.slice(2).includes(pack.prefix));

const API = "https://api.iconify.design";
const UA = "Templet_MCP/1.0 (+https://github.com/windri98/Templet_MCP)";
const BATCH = 180;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, attempt = 0) {
  const res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" } });
  if (res.status === 429 && attempt < 5) {
    await sleep(1000 * (attempt + 1));
    return getJson(url, attempt + 1);
  }
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

function safeName(name) {
  return String(name).replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.{2,}/g, ".");
}

function buildSvg(body, viewBox) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>\n`;
}

async function fetchCollectionNames(prefix) {
  const collection = await getJson(`${API}/collection?prefix=${encodeURIComponent(prefix)}`);
  const names = new Set();
  for (const name of collection.uncategorized || []) names.add(name);

  const categories = collection.categories;
  if (Array.isArray(categories)) {
    for (const category of categories) {
      for (const name of category.icons || []) names.add(name);
    }
  } else if (categories && typeof categories === "object") {
    // Iconify uses an object map (category -> names) for some collections.
    for (const list of Object.values(categories)) {
      for (const name of Array.isArray(list) ? list : []) names.add(name);
    }
  }
  return { collection, names: [...names] };
}

async function fetchBatch(prefix, names) {
  const url = `${API}/${encodeURIComponent(prefix)}.json?icons=${encodeURIComponent(names.join(","))}`;
  return getJson(url);
}

async function syncPack(pack, meta = {}) {
  console.log(`\n${pack.label} (${pack.prefix})`);
  const { collection, names } = await fetchCollectionNames(pack.prefix);
  console.log(`  ${names.length} icons`);

  const iconDir = join(ICON_ROOT, pack.prefix);
  await rm(iconDir, { recursive: true, force: true });
  await mkdir(iconDir, { recursive: true });

  const entries = [];
  let done = 0;

  for (let i = 0; i < names.length; i += BATCH) {
    const batch = names.slice(i, i + BATCH);
    const data = await fetchBatch(pack.prefix, batch);
    const baseWidth = data.width || collection.width || 24;
    const baseHeight = data.height || collection.height || 24;

    for (const name of batch) {
      const icon = data.icons?.[name];
      if (!icon?.body) continue;

      const width = icon.width || baseWidth;
      const height = icon.height || baseHeight;
      const left = icon.left || 0;
      const top = icon.top || 0;
      const viewBox = `${left} ${top} ${width} ${height}`;
      const file = `${safeName(name)}.svg`;

      await writeFile(join(iconDir, file), buildSvg(icon.body, viewBox));
      entries.push({ name, file, width, height, viewBox });
      done += 1;
    }

    process.stdout.write(`\r  downloaded ${done}/${names.length}`);
    await sleep(120);
  }

  entries.sort((a, b) => a.name.localeCompare(b.name));

  const index = {
    prefix: pack.prefix,
    label: pack.label,
    role: pack.role,
    total: entries.length,
    source: `${API}/${pack.prefix}`,
    license: meta.license?.spdx || collection.license?.spdx || null,
    licenseTitle: meta.license?.title || null,
    licenseUrl: meta.license?.url || collection.license?.url || null,
    author: meta.author?.name || collection.author?.name || null,
    authorUrl: meta.author?.url || collection.author?.url || null,
    category: meta.category || collection.category || null,
    palette: Boolean(meta.palette ?? collection.palette),
    icons: entries,
  };

  await mkdir(join(BRAND_ROOT, pack.prefix), { recursive: true });
  await writeFile(join(BRAND_ROOT, pack.prefix, "index.json"), JSON.stringify(index, null, 2) + "\n");
  console.log(`\r  saved ${entries.length} icons`);
  return {
    prefix: pack.prefix,
    label: pack.label,
    role: pack.role,
    total: entries.length,
    license: index.license,
    licenseTitle: index.licenseTitle,
    licenseUrl: index.licenseUrl,
    author: index.author,
    authorUrl: index.authorUrl,
    category: index.category,
  };
}

async function main() {
  await mkdir(ICON_ROOT, { recursive: true });
  await mkdir(BRAND_ROOT, { recursive: true });
  await mkdir(DATA_ROOT, { recursive: true });

  const collections = await getJson(`${API}/collections`);
  await writeFile(join(DATA_ROOT, "collections.json"), JSON.stringify({
    source: `${API}/collections`,
    fetchedAt: new Date().toISOString(),
    count: Object.keys(collections).length,
    collections,
  }, null, 2) + "\n");

  const summary = [];
  for (const pack of PACKS) {
    summary.push(await syncPack(pack, collections[pack.prefix] || {}));
  }

  const indexPath = join(BRAND_ROOT, "index.json");
  let existing = { packs: [] };
  try {
    existing = JSON.parse(await readFile(indexPath, "utf8"));
  } catch {
    // First run.
  }
  const merged = new Map((existing.packs || []).map((pack) => [pack.prefix, pack]));
  for (const pack of summary) merged.set(pack.prefix, pack);
  const packs = [
    "simple-icons", "logos", "cib", "skill-icons", "devicon", "fa6-brands",
  ].map((prefix) => merged.get(prefix)).filter(Boolean);

  await writeFile(indexPath, JSON.stringify({
    source: API,
    fetchedAt: new Date().toISOString(),
    packCount: packs.length,
    iconCount: packs.reduce((sum, p) => sum + p.total, 0),
    packs,
  }, null, 2) + "\n");

  console.log(`\nDone: ${summary.length} pack(s) updated, ${packs.length} total.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
