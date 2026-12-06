---
name: design-system
description: Use when choosing a colour palette, building a UI theme, or picking brand icons with the Templet MCP servers. Covers semantic colour tokens, WCAG contrast gates, icon style choice (mono vs colour vs wordmark), brand kits and exports.
---

# Design system workflow

You are composing a small design system inside the 4-phase delivery pipeline
(**`# PRD` → `# PROTOTYPE` → `# TEMPLATE` → `# IMPLEMENTASI`**):
**colour roles → contrast check → icons → export**. Never invent hex values or
icon names; always resolve them through the MCP tools first.

## Tools

Colour server (`templet-color`):

| Tool | When |
| --- | --- |
| `list_colorhunt_tags` | list all 49 Color Hunt colour + collection tags with palette counts |
| `browse_colorhunt` | browse/filter 863 curated 4-colour palettes (`popular`/`new`/`random`, multi-tag) |
| `get_colorhunt_palette` | inspect one 4-colour palette (hex/rgb/hsl, WCAG pairs, CSS, theme roles) |
| `list_presets` | brief is vague; find a theme by tag |
| `recommend_palette` | main entry: brief, preset id, `palette_code`, or base hex → semantic tokens |
| `generate_theme` | ready-to-paste CSS variables (light + dark), SCSS, Tailwind, or W3C tokens |
| `build_harmony` | need complementary/analogous/triadic colours |
| `check_contrast` | verify any pair before shipping |
| `search_colors` | find a colour by name, hex or tag |
| `get_palette` | browse one family |
| `export_palette` | CSS / SCSS / Tailwind / JSON |

Icon server (`templet-icon`):

| Tool | When |
| --- | --- |
| `recommend_icons` | pick icons by intent (`database`, `cloud`, `payment`, `social`…) |
| `get_brand` | one brand, best variant + alternatives |
| `get_brand_kit` | all variants (colour, mono, wordmark, dark, light) |
| `search_icons` | semantic search with aliases |
| `get_icon` | SVG / data URI / JSX for an exact icon |
| `build_sprite` | combine many icons into one sprite |
| `list_brand_packs` | check what is available offline |

## Procedure

### 1. Frame the brief

Extract: product type, audience, mood, light/dark mode, accessibility level.
If the user gives a base colour, keep it as `primary` unless contrast forces a
small adjustment.

### 2. Choose colour

1. Either pick a curated Color Hunt 4-colour palette (`browse_colorhunt({tags, sort:"popular"})`
   → `get_colorhunt_palette({code})` → `recommend_palette({palette_code})`), OR call
   `recommend_palette({brief})` / `{preset}` / `{base_color, mode}`.
2. Read the returned `tokens`: `background`, `surface`, `border`, `text`,
   `muted`, `primary`, `accent`.
3. Enforce gates:
   - `textOnBackground >= 7` (AAA body text), never below 4.5.
   - `primaryOnBackground >= 4.5` when primary is used for text/links;
     `>= 3` is acceptable only for large text or UI borders.
   - `mutedOnBackground >= 4.5` for secondary text.
4. If a gate fails, call `check_contrast` and use its `suggestion.hex`.
5. Optional: `build_harmony` for charts or illustration accents.

### 3. Choose icons

1. `recommend_icons({intent:"database"})` for a stack, or
   `get_brand({brand})` for one logo.
2. Style rules:
   - **UI chrome / nav / feature lists** → `style:"mono"` (currentColor,
     inherits text colour, safe on any background).
   - **Marketing / logo wall / integrations** → `style:"color"`.
   - **Header lockup with company name** → `style:"wordmark"`, only at
     width ≥ 120 px.
   - Never use a wordmark at 16–24 px.
3. Always check `license` and `attributionRequired`. For `CC-BY-4.0` icons
   (`fa6-brands`) include the attribution from `docs/SOURCES.md`.
4. Use `get_brand_kit` when the same brand appears in several places, so the
   variant stays consistent.

### 4. Export

- Colours → `generate_theme({brief, format:"css"|"tailwind"|"scss"|"tokens"})`
  for semantic theme variables, or `export_palette({format:"css"})` for raw families.
- One icon → `get_icon({format:"svg"|"jsx"|"datauri"})`.
- Many icons → `build_sprite`.
- Include the licence/attribution note in the deliverable when required.

## Output contract

Return a compact design-token block plus the icon list:

```json
{
  "theme": {
    "mode": "light",
    "tokens": { "background": "#…", "surface": "#…", "border": "#…",
                "text": "#…", "muted": "#…", "primary": "#…", "accent": "#…" }
  },
  "contrast": { "textOnBackground": 12.4, "primaryOnBackground": 5.1 },
  "icons": [
    { "brand": "github", "collection": "simple-icons", "style": "mono", "license": "CC0-1.0" }
  ],
  "attribution": []
}
```

Then provide the code (CSS variables / Tailwind config / JSX) only when asked.

## Failure handling

- Unknown preset → call `list_presets` and pick the closest tag.
- Brand not found → `search_icons` with an intent tag; if still missing, say so
  instead of inventing an icon.
- Contrast impossible with the requested brand colour → keep the brand colour
  for large surfaces and use a darkened variant for text; report the trade-off.
- Do not silently switch light/dark mode; state the change.
