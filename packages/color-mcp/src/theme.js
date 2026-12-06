/**
 * Theme generation: turn the semantic tokens from buildTheme() into a complete,
 * ready-to-paste set of CSS custom properties (plus SCSS / Tailwind / JSON).
 *
 * Every derived colour is computed from the base tokens, and every foreground
 * is contrast-checked so the AGENTS.md gates hold:
 *   text ≥ 7, muted/primary/status text ≥ 4.5, accent/border UI ≥ 3.
 */
import { bestTextOn, buildTheme, contrastRatio, ensureContrast, hexToHsl, hslToHex, mix } from "./color.js";

/** Contrast gates from AGENTS.md. `min` is the hard floor, `target` the goal. */
export const GATES = [
  { id: "text-on-background", fg: "text", bg: "background", target: 7, min: 4.5 },
  { id: "text-on-surface", fg: "text", bg: "surface", target: 7, min: 4.5 },
  { id: "muted-on-background", fg: "muted", bg: "background", target: 4.5, min: 4.5 },
  { id: "primary-on-background", fg: "primary", bg: "background", target: 4.5, min: 4.5 },
  { id: "primary-foreground-on-primary", fg: "primary-foreground", bg: "primary", target: 4.5, min: 4.5 },
  { id: "primary-foreground-on-primary-hover", fg: "primary-foreground", bg: "primary-hover", target: 4.5, min: 4.5 },
  { id: "accent-on-background", fg: "accent", bg: "background", target: 3, min: 3 },
  { id: "accent-foreground-on-accent", fg: "accent-foreground", bg: "accent", target: 4.5, min: 4.5 },
  { id: "ring-on-background", fg: "ring", bg: "background", target: 3, min: 3 },
  { id: "success-on-background", fg: "success", bg: "background", target: 4.5, min: 4.5 },
  { id: "warning-on-background", fg: "warning", bg: "background", target: 4.5, min: 4.5 },
  { id: "danger-on-background", fg: "danger", bg: "background", target: 4.5, min: 4.5 },
  { id: "info-on-background", fg: "info", bg: "background", target: 4.5, min: 4.5 },
];

const STATUS_HUES = { success: 142, warning: 36, danger: 4, info: 208 };

/** Order matters: it is the order of the emitted CSS variables. */
export const TOKEN_ORDER = [
  "background", "foreground", "surface", "surface-foreground", "border", "input", "ring",
  "text", "muted", "primary", "primary-hover", "primary-foreground",
  "accent", "accent-foreground",
  "success", "success-foreground", "warning", "warning-foreground",
  "danger", "danger-foreground", "info", "info-foreground",
];

function statusColour(hue, background, mode) {
  const start = mode === "dark" ? hslToHex(hue, 70, 62) : hslToHex(hue, 75, 36);
  return ensureContrast(start, background, 4.5, mode === "dark" ? "lighten" : "darken");
}

/**
 * Foreground for a filled colour. bestTextOn() prefers soft #111111/#ffffff;
 * for mid-luminance fills that can miss 4.5, so fall back to pure black/white,
 * one of which always clears 4.5 against any sRGB colour.
 */
function onColour(bg) {
  const soft = bestTextOn(bg);
  if ((contrastRatio(soft, bg) || 0) >= 4.5) return soft;
  return contrastRatio("#000000", bg) >= contrastRatio("#ffffff", bg) ? "#000000" : "#ffffff";
}

/** Make sure `fg` reaches `target` against `bg`, moving away from `bg`. */
function safeOn(fg, bg, target) {
  if ((contrastRatio(fg, bg) || 0) >= target) return fg;
  const bgL = hexToHsl(bg).l;
  return ensureContrast(fg, bg, target, bgL >= 50 ? "darken" : "lighten");
}

/** Expand the 7 base tokens into the full CSS token set for one mode. */
export function expandTokens(theme) {
  const t = theme.tokens;
  const mode = theme.mode;
  const text = safeOn(t.text, t.background, 7);
  const muted = safeOn(t.muted, t.background, 4.5);
  // Hover moves the primary toward the text colour: darker in light mode,
  // lighter in dark mode, which only increases contrast with its foreground.
  const primaryHover = mix(t.primary, text, 0.18);
  const primaryForeground = onColour(t.primary);
  const out = {
    background: t.background,
    foreground: text,
    surface: t.surface,
    "surface-foreground": safeOn(text, t.surface, 7),
    border: t.border,
    input: t.border,
    ring: safeOn(t.primary, t.background, 3),
    text,
    muted,
    primary: t.primary,
    "primary-hover": primaryHover,
    "primary-foreground": primaryForeground,
    accent: t.accent,
    "accent-foreground": onColour(t.accent),
  };
  for (const [name, hue] of Object.entries(STATUS_HUES)) {
    const colour = statusColour(hue, t.background, mode);
    out[name] = colour;
    out[`${name}-foreground`] = onColour(colour);
  }
  return out;
}

export function checkGates(tokens) {
  const rows = GATES.map((gate) => {
    const ratio = contrastRatio(tokens[gate.fg], tokens[gate.bg]);
    return { id: gate.id, ratio, target: gate.target, min: gate.min, pass: ratio >= gate.min, meetsTarget: ratio >= gate.target };
  });
  return { pass: rows.every((row) => row.pass), failed: rows.filter((row) => !row.pass).map((row) => row.id), checks: rows };
}

/** Build light (and optionally dark) token sets from a base/accent pair. */
export function generateThemeSet({ base, accent, mode = "light", includeDark = true }) {
  const primaryTheme = buildTheme({ base, accent, mode });
  const modes = { [mode]: primaryTheme };
  if (includeDark) {
    const other = mode === "dark" ? "light" : "dark";
    modes[other] = buildTheme({ base, accent, mode: other });
  }
  const result = {};
  for (const [name, theme] of Object.entries(modes)) {
    const tokens = expandTokens(theme);
    result[name] = { tokens, gates: checkGates(tokens) };
  }
  return { defaultMode: mode, base: primaryTheme.base, accentSource: primaryTheme.accentSource, modes: result };
}

function varName(prefix, token) {
  return prefix ? `--${prefix}-${token}` : `--${token}`;
}

function declarations(tokens, prefix, indent) {
  return TOKEN_ORDER.map((key) => `${indent}${varName(prefix, key)}: ${tokens[key]};`).join("\n");
}

function cssBlock(selector, mode, tokens, prefix, indent = "") {
  return `${indent}${selector} {\n${indent}  color-scheme: ${mode};\n${declarations(tokens, prefix, `${indent}  `)}\n${indent}}`;
}

export function renderCss(set, { prefix = "color", selector = ":root", header } = {}) {
  const { defaultMode, modes } = set;
  const other = defaultMode === "dark" ? "light" : "dark";
  const parts = [`/* ${header || "Generated by templet-color-mcp generate_theme"} */`];
  parts.push(cssBlock(selector, defaultMode, modes[defaultMode].tokens, prefix));
  if (modes[other]) {
    const scoped = selector === ":root" ? "" : selector;
    parts.push(cssBlock(`${scoped}[data-theme="${other}"]`, other, modes[other].tokens, prefix));
    parts.push(
      `@media (prefers-color-scheme: ${other}) {\n` +
        `${cssBlock(`${selector}:not([data-theme="${defaultMode}"])`, other, modes[other].tokens, prefix, "  ")}\n}`,
    );
  }
  return `${parts.join("\n\n")}\n`;
}

export function renderScss(set, { prefix = "color" } = {}) {
  const lines = ["// Generated by templet-color-mcp generate_theme"];
  for (const [mode, { tokens }] of Object.entries(set.modes)) {
    lines.push("", `// ${mode}`);
    for (const key of TOKEN_ORDER) lines.push(`$${prefix ? `${prefix}-` : ""}${key}${mode === set.defaultMode ? "" : `-${mode}`}: ${tokens[key]};`);
  }
  lines.push("", "$theme: (");
  for (const [mode, { tokens }] of Object.entries(set.modes)) {
    lines.push(`  "${mode}": (`);
    for (const key of TOKEN_ORDER) lines.push(`    "${key}": ${tokens[key]},`);
    lines.push("  ),");
  }
  lines.push(");", "");
  return lines.join("\n");
}

export function renderTailwind(set, { prefix = "color" } = {}) {
  const ref = (key) => `var(${varName(prefix, key)})`;
  const colors = {};
  for (const key of TOKEN_ORDER) {
    const match = key.match(/^(.+)-(foreground|hover)$/);
    if (match) {
      const [, group, sub] = match;
      if (typeof colors[group] !== "object") colors[group] = { DEFAULT: ref(group) };
      colors[group][sub] = ref(key);
    } else if (typeof colors[key] !== "object") {
      colors[key] = ref(key);
    }
  }
  return [
    "/* 1) Paste the CSS variables (format: css) into your global stylesheet. */",
    "/* 2) Reference them from tailwind.config.js: */",
    "/** @type {import('tailwindcss').Config} */",
    "module.exports = {",
    "  darkMode: ['selector', '[data-theme=\"dark\"]'],",
    "  theme: {",
    "    extend: {",
    `      colors: ${JSON.stringify(colors, null, 2).replace(/\n/g, "\n      ")},`,
    "    },",
    "  },",
    "};",
    "",
  ].join("\n");
}

/** W3C Design Tokens (DTCG) flavoured JSON. */
export function renderTokensJson(set) {
  const out = {};
  for (const [mode, { tokens }] of Object.entries(set.modes)) {
    out[mode] = Object.fromEntries(TOKEN_ORDER.map((key) => [key, { $type: "color", $value: tokens[key] }]));
  }
  return out;
}
