/**
 * Colour maths shared by the MCP server and the scrape script.
 * Everything here is deterministic and dependency-free.
 */

export function normaliseHex(input) {
  let value = String(input || "").trim().toLowerCase();
  if (!value.startsWith("#")) value = `#${value}`;
  if (/^#[0-9a-f]{3}$/.test(value)) {
    value = `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
  }
  return /^#[0-9a-f]{6}$/.test(value) ? value : null;
}

export function hexToRgb(hex) {
  const value = normaliseHex(hex);
  if (!value) return null;
  return {
    r: parseInt(value.slice(1, 3), 16),
    g: parseInt(value.slice(3, 5), 16),
    b: parseInt(value.slice(5, 7), 16),
  };
}

export function rgbToHex({ r, g, b }) {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

export function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return { h: Math.round(h * 360) % 360, s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  s = Math.max(0, Math.min(100, s)) / 100;
  l = Math.max(0, Math.min(100, l)) / 100;
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, h) * 255),
    b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  };
}

export function hslToHex(h, s, l) {
  return rgbToHex(hslToRgb(h, s, l));
}

export function hexToHsl(hex) {
  const rgb = hexToRgb(hex);
  return rgb ? rgbToHsl(rgb.r, rgb.g, rgb.b) : null;
}

export function relativeLuminance(r, g, b) {
  const channel = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a, b) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  if (!ca || !cb) return null;
  const la = relativeLuminance(ca.r, ca.g, ca.b);
  const lb = relativeLuminance(cb.r, cb.g, cb.b);
  const light = Math.max(la, lb);
  const dark = Math.min(la, lb);
  return Math.round(((light + 0.05) / (dark + 0.05)) * 100) / 100;
}

export function bestTextOn(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return "#111111";
  const white = contrastRatio(hex, "#ffffff");
  const black = contrastRatio(hex, "#111111");
  return black >= white ? "#111111" : "#ffffff";
}

export function wcag(ratio) {
  if (ratio == null) return null;
  return {
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3,
    aaaNormal: ratio >= 7,
    aaaLarge: ratio >= 4.5,
  };
}

export function contrastReport(foreground, background) {
  const ratio = contrastRatio(foreground, background);
  return { foreground: normaliseHex(foreground), background: normaliseHex(background), ratio, wcag: wcag(ratio) };
}

/** Human/agent-friendly labels derived from HSL. */
export function colorTags(hex) {
  const hsl = hexToHsl(hex);
  if (!hsl) return [];
  const { h, s, l } = hsl;
  const tags = [];

  if (s < 12) {
    tags.push("neutral");
  } else {
    let hue;
    if (h < 15 || h >= 345) hue = "red";
    else if (h < 45) hue = "orange";
    else if (h < 70) hue = "yellow";
    else if (h < 95) hue = "lime";
    else if (h < 155) hue = "green";
    else if (h < 185) hue = "teal";
    else if (h < 210) hue = "cyan";
    else if (h < 255) hue = "blue";
    else if (h < 290) hue = "purple";
    else if (h < 330) hue = "magenta";
    else hue = "pink";
    tags.push(hue);

    if (h <= 65 || h >= 330) tags.push("warm");
    else if (h >= 150 && h <= 285) tags.push("cool");
    else tags.push("balanced");

    // Browns are dark, moderately saturated reds/oranges; very saturated dark
    // reds stay "red" so maroon and crimson are not mislabelled.
    if (l <= 45 && s >= 20 && s <= 80 && (h < 20 || (h >= 20 && h < 50))) {
      tags.push("brown", "earthy");
    }
    if (h >= 60 && h < 95 && s >= 20 && l <= 55) tags.push("olive", "earthy");
    if (s >= 20 && s <= 60 && l >= 72) tags.push("pastel");
  }

  if (l <= 20) tags.push("very-dark");
  else if (l <= 35) tags.push("dark");
  else if (l <= 55) tags.push("medium");
  else if (l <= 75) tags.push("light");
  else tags.push("pale");

  if (s < 20) tags.push("muted");
  else if (s < 65) tags.push("soft");
  else tags.push("vivid");

  return [...new Set(tags)];
}

export function rotateHue(hex, degrees) {
  const hsl = hexToHsl(hex);
  if (!hsl) return null;
  return hslToHex(hsl.h + degrees, hsl.s, hsl.l);
}

export function withLightness(hex, lightness) {
  const hsl = hexToHsl(hex);
  if (!hsl) return null;
  return hslToHex(hsl.h, hsl.s, lightness);
}

export function mix(a, b, weight = 0.5) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  if (!ca || !cb) return null;
  const w = Math.max(0, Math.min(1, weight));
  return rgbToHex({
    r: ca.r * (1 - w) + cb.r * w,
    g: ca.g * (1 - w) + cb.g * w,
    b: ca.b * (1 - w) + cb.b * w,
  });
}

/** Nudge a colour's lightness until it reaches `target` contrast against `against`. */
export function ensureContrast(hex, against, target = 4.5, prefer = "darken") {
  let hsl = hexToHsl(hex);
  if (!hsl) return null;
  const step = prefer === "lighten" ? 2 : -2;
  let current = hex;
  for (let i = 0; i < 40; i += 1) {
    if ((contrastRatio(current, against) || 0) >= target) return current;
    hsl = { ...hsl, l: Math.max(0, Math.min(100, hsl.l + step)) };
    current = hslToHex(hsl.h, hsl.s, hsl.l);
  }
  return prefer === "lighten" ? "#ffffff" : "#000000";
}

export const HARMONY_SCHEMES = {
  complementary: [0, 180],
  analogous: [-30, 0, 30],
  triadic: [0, 120, 240],
  tetradic: [0, 90, 180, 270],
  split: [0, 150, 210],
  monochrome: [0, 0, 0, 0],
};

export function buildHarmony(hex, scheme = "analogous", count) {
  const base = normaliseHex(hex);
  if (!base) return null;
  const angles = HARMONY_SCHEMES[scheme];
  if (!angles) return null;
  const hsl = hexToHsl(base);
  let colors = angles.map((angle, index) => {
    if (scheme === "monochrome") {
      const lightness = [hsl.l, Math.max(10, hsl.l - 22), Math.min(92, hsl.l + 22), Math.max(8, hsl.l - 38)][index] ?? hsl.l;
      return { hex: hslToHex(hsl.h, hsl.s, lightness), role: ["base", "shade", "tint", "deep"][index] ?? "step", hsl: { ...hsl, l: Math.round(lightness) } };
    }
    const value = hslToHex(hsl.h + angle, hsl.s, hsl.l);
    return { hex: value, role: angle === 0 ? "base" : `rotate-${angle}`, hsl: hexToHsl(value) };
  });
  if (count) colors = colors.slice(0, Math.max(1, count));
  return colors;
}

/** Build a contrast-safe semantic theme from a base and optional accent. */
export function buildTheme({ base, accent, mode = "light" }) {
  const baseHex = normaliseHex(base) || "#334155";
  const hsl = hexToHsl(baseHex);
  const accentHex = normaliseHex(accent) || rotateHue(baseHex, 180);

  if (mode === "dark") {
    const background = hslToHex(hsl.h, Math.min(24, Math.max(8, hsl.s)), 8);
    const surface = hslToHex(hsl.h, Math.min(22, Math.max(8, hsl.s)), 12);
    const border = hslToHex(hsl.h, Math.min(18, Math.max(6, hsl.s)), 22);
    const text = hslToHex(hsl.h, Math.min(14, hsl.s), 96);
    const muted = hslToHex(hsl.h, Math.min(10, hsl.s), 66);
    const primary = ensureContrast(hslToHex(hsl.h, Math.min(85, Math.max(45, hsl.s)), Math.max(55, hsl.l)), background, 4.5, "lighten");
    const accentSafe = ensureContrast(hslToHex(hexToHsl(accentHex).h, Math.min(90, Math.max(50, hexToHsl(accentHex).s)), Math.max(55, hexToHsl(accentHex).l)), background, 3, "lighten");
    return themeResult({ background, surface, border, text, muted, primary, accent: accentSafe, mode, base: baseHex, accentSource: accentHex });
  }

  const background = hslToHex(hsl.h, Math.min(30, Math.max(6, hsl.s)), 97);
  const surface = "#ffffff";
  const border = hslToHex(hsl.h, Math.min(24, Math.max(6, hsl.s)), 88);
  const text = hslToHex(hsl.h, Math.min(18, hsl.s), 12);
  const muted = hslToHex(hsl.h, Math.min(12, hsl.s), 42);
  const primary = ensureContrast(hslToHex(hsl.h, Math.min(90, Math.max(45, hsl.s)), Math.min(46, hsl.l)), background, 4.5, "darken");
  const accentHsl = hexToHsl(accentHex);
  const accentSafe = ensureContrast(hslToHex(accentHsl.h, Math.min(90, Math.max(50, accentHsl.s)), Math.min(52, accentHsl.l)), background, 3, "darken");
  return themeResult({ background, surface, border, text, muted, primary, accent: accentSafe, mode, base: baseHex, accentSource: accentHex });
}

function themeResult(tokens) {
  const contrast = {
    textOnBackground: contrastReport(tokens.text, tokens.background),
    textOnSurface: contrastReport(tokens.text, tokens.surface),
    mutedOnBackground: contrastReport(tokens.muted, tokens.background),
    primaryOnBackground: contrastReport(tokens.primary, tokens.background),
    accentOnBackground: contrastReport(tokens.accent, tokens.background),
    textOnPrimary: contrastReport(bestTextOn(tokens.primary), tokens.primary),
    textOnAccent: contrastReport(bestTextOn(tokens.accent), tokens.accent),
  };
  return {
    mode: tokens.mode,
    base: tokens.base,
    accentSource: tokens.accentSource,
    tokens: Object.fromEntries(Object.entries(tokens).filter(([key]) => ["background", "surface", "border", "text", "muted", "primary", "accent"].includes(key))),
    contrast: Object.fromEntries(Object.entries(contrast).map(([key, value]) => [key, { ratio: value.ratio, ...value.wcag }])),
    textOn: { primary: bestTextOn(tokens.primary), accent: bestTextOn(tokens.accent) },
  };
}
