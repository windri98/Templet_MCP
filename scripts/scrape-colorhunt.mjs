#!/usr/bin/env node
/**
 * Sync curated 4-color palettes from Color Hunt (https://colorhunt.co) into a
 * local offline dataset at `packages/color-mcp/data/colorhunt.json`.
 *
 * Endpoint and taxonomy observed via REA runtime inspection of colorhunt.co:
 *   POST https://colorhunt.co/php/feed.php
 *   body: step=<n>&sort=<popular|new>&tags=<tag>&timeframe=<30|365|4000>
 *
 * Usage: node scripts/scrape-colorhunt.mjs
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bestTextOn, hexToRgb, rgbToHsl } from "../packages/color-mcp/src/color.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DATA = join(ROOT, "packages/color-mcp/data");

export const COLOR_TAGS = [
  "blue", "teal", "mint", "green", "sage", "yellow", "beige", "brown",
  "orange", "peach", "red", "maroon", "pink", "purple", "navy", "black",
  "grey", "white",
];

export const COLLECTION_TAGS = [
  "pastel", "vintage", "retro", "neon", "gold", "light", "dark", "warm",
  "cold", "summer", "fall", "winter", "spring", "happy", "nature", "earth",
  "night", "space", "rainbow", "gradient", "sunset", "sky", "sea", "kids",
  "skin", "food", "cream", "coffee", "wedding", "christmas", "halloween",
];

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchFeed({ step = 0, sort = "popular", tags = "", timeframe = "4000" }) {
  const body = new URLSearchParams({
    step: String(step),
    sort,
    tags,
    timeframe: String(timeframe),
  });
  const res = await fetch("https://colorhunt.co/php/feed.php", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      "x-requested-with": "XMLHttpRequest",
      referer: "https://colorhunt.co/",
      origin: "https://colorhunt.co",
      "user-agent": UA,
      accept: "application/json, text/html, */*",
    },
    body: body.toString(),
  });
  if (!res.ok) throw new Error(`feed.php (${sort}/${tags}/step=${step}): HTTP ${res.status}`);
  const text = await res.text();
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) return [];
  return parsed;
}

function decodePalette(code) {
  const clean = String(code || "").trim().toLowerCase();
  if (!/^[0-9a-f]{24}$/.test(clean)) return null;
  const colors = [];
  for (let i = 0; i < 4; i += 1) {
    const hex = `#${clean.slice(i * 6, i * 6 + 6)}`;
    const rgb = hexToRgb(hex);
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    colors.push({
      hex,
      rgb,
      hsl,
      contrastText: bestTextOn(hex),
    });
  }
  return { code: clean, colors };
}

async function main() {
  await mkdir(OUT_DATA, { recursive: true });

  const byCode = new Map();
  let newRankCounter = 0;
  let popularRankCounter = 0;

  function upsert(item, { tag = null, isNew = false, isPopular = false } = {}) {
    const decoded = decodePalette(item?.code);
    if (!decoded) return;
    const likes = Math.max(0, Number.parseInt(String(item.likes || "0").replace(/[^0-9]/g, ""), 10) || 0);
    const date = String(item.date || "").trim();

    let record = byCode.get(decoded.code);
    if (!record) {
      record = {
        code: decoded.code,
        url: `https://colorhunt.co/palette/${decoded.code}`,
        likes,
        date,
        tags: new Set(),
        newRank: null,
        popularRank: null,
        colors: decoded.colors,
      };
      byCode.set(decoded.code, record);
    } else {
      if (likes > record.likes) record.likes = likes;
      if (!record.date && date) record.date = date;
    }

    if (tag) record.tags.add(tag);
    if (isNew && record.newRank === null) record.newRank = newRankCounter++;
    if (isPopular && record.popularRank === null) record.popularRank = popularRankCounter++;
  }

  // 1. Top popular palettes (all-time)
  for (let step = 0; step < 5; step += 1) {
    process.stdout.write(`fetch popular step=${step} … `);
    const items = await fetchFeed({ step, sort: "popular", tags: "", timeframe: "4000" });
    for (const item of items) upsert(item, { isPopular: true });
    console.log(`${items.length} palettes`);
    await sleep(160);
  }

  // 2. Latest new palettes
  for (let step = 0; step < 3; step += 1) {
    process.stdout.write(`fetch new step=${step} … `);
    const items = await fetchFeed({ step, sort: "new", tags: "", timeframe: "30" });
    for (const item of items) upsert(item, { isNew: true });
    console.log(`${items.length} palettes`);
    await sleep(160);
  }

  // 3. Popular palettes for each of the 49 Color Hunt tags (18 color + 31 collection)
  const allTags = [...COLOR_TAGS, ...COLLECTION_TAGS];
  for (const tag of allTags) {
    process.stdout.write(`fetch tag=${tag} … `);
    const items = await fetchFeed({ step: 0, sort: "popular", tags: tag, timeframe: "4000" });
    for (const item of items) upsert(item, { tag });
    console.log(`${items.length} palettes`);
    await sleep(140);
  }

  const palettes = [...byCode.values()]
    .map((entry) => ({
      code: entry.code,
      url: entry.url,
      likes: entry.likes,
      date: entry.date,
      tags: [...entry.tags].sort(),
      ...(entry.newRank !== null ? { newRank: entry.newRank } : {}),
      ...(entry.popularRank !== null ? { popularRank: entry.popularRank } : {}),
      colors: entry.colors,
    }))
    .sort((a, b) => b.likes - a.likes || a.code.localeCompare(b.code));

  const payload = {
    source: "https://colorhunt.co",
    note: "Curated 4-color palettes (hex codes, likes, and tag memberships) synced from Color Hunt for offline MCP use. Branding belongs to Color Hunt.",
    fetchedAt: new Date().toISOString(),
    paletteCount: palettes.length,
    colorTags: COLOR_TAGS,
    collectionTags: COLLECTION_TAGS,
    palettes,
  };

  await writeFile(join(OUT_DATA, "colorhunt.json"), JSON.stringify(payload, null, 2) + "\n");
  console.log(`\nWrote ${payload.paletteCount} curated 4-color palettes across ${allTags.length} tags to packages/color-mcp/data/colorhunt.json.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
