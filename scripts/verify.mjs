#!/usr/bin/env node
/**
 * Structural integrity check for the data and templates in this repo.
 * Does not need network access.
 *
 * Usage: node scripts/verify.mjs
 */
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let problems = 0;

function fail(message) {
  problems += 1;
  console.error(`  FAIL ${message}`);
}

function ok(message) {
  console.log(`  ok   ${message}`);
}

function assert(condition, message) {
  if (!condition) fail(message);
  return condition;
}

function readJson(relative) {
  const path = join(ROOT, relative);
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`${relative}: ${error.message}`);
    return null;
  }
}

function checkColors() {
  console.log("\ncolor-mcp");
  const data = readJson("packages/color-mcp/data/palettes.json");
  if (!data) return;

  assert(Number.isFinite(data.groupCount) && data.groupCount === data.groups.length, `groupCount ${data.groupCount} != ${data.groups.length}`);
  const total = data.groups.reduce((sum, group) => sum + group.colors.length, 0);
  assert(data.colorCount === total, `colorCount ${data.colorCount} != ${total}`);
  assert(data.groups.every((group) => group.count === group.colors.length), "a group count does not match its colour array");

  const slugs = new Set();
  let badHex = 0;
  let badRgb = 0;
  let badHsl = 0;
  let badContrast = 0;

  for (const group of data.groups) {
    assert(/^[a-z0-9-]+$/.test(group.slug), `invalid group slug ${group.slug}`);
    assert(!slugs.has(group.slug), `duplicate group slug ${group.slug}`);
    slugs.add(group.slug);
    assert(group.colors.length > 0, `group ${group.slug} is empty`);

    const colorSlugs = new Set();
    for (const colour of group.colors) {
      if (!/^#[0-9a-f]{6}$/.test(colour.hex)) badHex += 1;
      if (!Number.isInteger(colour.rgb?.r) || colour.rgb.r < 0 || colour.rgb.r > 255) badRgb += 1;
      if (!Number.isInteger(colour.rgb?.g) || colour.rgb.g < 0 || colour.rgb.g > 255) badRgb += 1;
      if (!Number.isInteger(colour.rgb?.b) || colour.rgb.b < 0 || colour.rgb.b > 255) badRgb += 1;
      const fromHex = `#${[colour.rgb?.r, colour.rgb?.g, colour.rgb?.b].map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;
      if (fromHex !== colour.hex) badRgb += 1;
      if (colour.hsl?.h < 0 || colour.hsl?.h > 360 || colour.hsl?.s < 0 || colour.hsl?.s > 100 || colour.hsl?.l < 0 || colour.hsl?.l > 100) badHsl += 1;
      if (!/^#[0-9a-f]{6}$/.test(colour.contrastText || "")) badContrast += 1;
      if (colorSlugs.has(colour.slug)) fail(`${group.slug}: duplicate colour slug ${colour.slug}`);
      colorSlugs.add(colour.slug);
    }
  }

  assert(badHex === 0, `${badHex} invalid hex values`);
  assert(badRgb === 0, `${badRgb} rgb values do not match hex`);
  assert(badHsl === 0, `${badHsl} invalid hsl values`);
  assert(badContrast === 0, `${badContrast} invalid contrastText values`);
  if (!problems) ok(`${data.groupCount} groups, ${data.colorCount} colours, brown=${data.groups.find((g) => g.slug === "brown")?.count}`);

  for (const template of ["preview.html", "palette.css", "palette.scss", "tailwind.config.cjs"]) {
    const path = join(ROOT, "packages/color-mcp/templates", template);
    assert(existsSync(path) && statSync(path).size > 0, `missing or empty template ${template}`);
  }
}

function checkIcons() {
  console.log("\nicon-mcp");
  const root = readJson("packages/icon-mcp/data/brands/index.json");
  if (!root) return;

  assert(root.packCount === root.packs.length, `packCount ${root.packCount} != ${root.packs.length}`);
  const total = root.packs.reduce((sum, pack) => sum + pack.total, 0);
  assert(root.iconCount === total, `iconCount ${root.iconCount} != ${total}`);
  assert(root.packs.every((pack) => pack.license), "a pack has no licence");

  let fileCount = 0;
  for (const pack of root.packs) {
    const indexPath = join(ROOT, "packages/icon-mcp/data/brands", pack.prefix, "index.json");
    let index = null;
    try {
      index = JSON.parse(readFileSync(indexPath, "utf8"));
    } catch (error) {
      fail(`${pack.prefix}/index.json: ${error.message}`);
      continue;
    }

    assert(index.total === index.icons.length, `${pack.prefix}: total ${index.total} != icons ${index.icons.length}`);
    assert(index.total === pack.total, `${pack.prefix}: pack total mismatch`);
    assert(index.icons.length > 0, `${pack.prefix}: no icons`);
    assert(index.license, `${pack.prefix}: no licence in index`);

    const names = new Set();
    for (const icon of index.icons) {
      if (names.has(icon.name)) fail(`${pack.prefix}: duplicate icon name ${icon.name}`);
      names.add(icon.name);
      const file = join(ROOT, "packages/icon-mcp/icons", pack.prefix, icon.file);
      if (!existsSync(file)) {
        fail(`${pack.prefix}/${icon.file}: missing file`);
        continue;
      }
      fileCount += 1;
      const svg = readFileSync(file, "utf8");
      if (!svg.startsWith("<svg")) fail(`${pack.prefix}/${icon.file}: does not start with <svg`);
      if (!svg.trimEnd().endsWith("</svg>")) fail(`${pack.prefix}/${icon.file}: does not end with </svg>`);
      if (!svg.includes('xmlns="http://www.w3.org/2000/svg"')) fail(`${pack.prefix}/${icon.file}: missing xmlns`);
      if (!icon.viewBox) fail(`${pack.prefix}/${icon.name}: missing viewBox`);
    }
    assert(fileCount > 0, "no icon files found");
  }

  assert(fileCount === root.iconCount, `file count ${fileCount} != iconCount ${root.iconCount}`);
  if (!problems) ok(`${root.packCount} packs, ${root.iconCount} SVG files, all well-formed`);

  const collections = readJson("packages/icon-mcp/data/collections.json");
  if (collections) {
    assert(collections.count === Object.keys(collections.collections).length, "collections count mismatch");
    for (const pack of root.packs) {
      assert(Boolean(collections.collections[pack.prefix]), `collection ${pack.prefix} missing from catalogue`);
    }
    if (!problems) ok(`${collections.count} Iconify collections catalogued`);
  }

  for (const template of ["gallery.html", "sprite-example.html", "react-icon.jsx", "USAGE.md"]) {
    const path = join(ROOT, "packages/icon-mcp/templates", template);
    assert(existsSync(path) && statSync(path).size > 0, `missing or empty template ${template}`);
  }
}

function checkRepo() {
  console.log("\nrepo");
  for (const required of ["README.md", "LICENSE", ".gitignore", "docs/SOURCES.md", "docs/EVIDENCE.md", "examples/opencode.json"]) {
    assert(existsSync(join(ROOT, required)), `missing ${required}`);
  }
  const evidence = join(ROOT, "docs/evidence/rea-evidence.json");
  if (assert(existsSync(evidence), "missing docs/evidence/rea-evidence.json")) {
    const data = JSON.parse(readFileSync(evidence, "utf8"));
    assert(Array.isArray(data.captures) && data.captures.length === 2, "expected 2 REA captures");
    assert(data.captures.every((capture) => capture.evidenceId?.startsWith("ev_")), "invalid evidence id");
    assert(data.captures.every((capture) => existsSync(join(ROOT, "docs/evidence", capture.screenshot.file))), "missing screenshot");
    const brown = data.captures.find((capture) => capture.url.includes("html-color.codes/brown"));
    if (assert(Boolean(brown), "missing html-color capture")) {
      const palettes = JSON.parse(readFileSync(join(ROOT, "packages/color-mcp/data/palettes.json"), "utf8"));
      const expected = palettes.groups.find((group) => group.slug === "brown").count;
      assert(brown.dom?.hexAttributes?.unique === expected, `DOM uniques ${brown.dom?.hexAttributes?.unique} != palette ${expected}`);
    }
  }
  if (!problems) ok("required files and REA evidence present");
}

checkColors();
checkIcons();
checkRepo();

console.log(problems ? `\n${problems} problem(s) found` : "\nall checks passed");
if (problems) process.exitCode = 1;
