# AGENTS.md

This repository is a **design template library for AI agents**. It ships two
MCP servers:

- `templet-color` — 863 curated Color Hunt 4-colour palettes (49 tags), 22 colour families, 20 curated themes, harmony and WCAG tools.
- `templet-icon` — 8.496 brand SVG icons across 6 packs, aliases and brand kits.

## Rules for agents

1. **Use the MCP tools, never guess.** Do not invent hex values, colour names or
   icon file names. Resolve everything through the servers.
2. **Colour first, then icons.** Start with `browse_colorhunt` (pick a curated
   4-colour palette by tag/sort and pass its `palette_code`) or `recommend_palette`
   (by brief/preset/hex), then call `generate_theme` for ready-to-paste CSS
   variables, enforce the contrast gates, and pick icons.
3. **Contrast gates:** body text ≥ 7:1 (never < 4.5), primary text/links ≥ 4.5,
   large text or UI borders ≥ 3. Use `check_contrast` when unsure.
4. **Icon style:** `mono` for UI chrome, `color` for marketing/logo walls,
   `wordmark` only at ≥ 120 px. Use `get_brand_kit` to stay consistent.
5. **Licences:** read `license` and `attributionRequired` from the tool output.
   CC-BY-4.0 icons (`fa6-brands`) need attribution.
6. **Stay offline.** Data is local; do not scrape the source sites at runtime.
7. **Follow the 4-phase delivery pipeline** when building a product or feature:
   `# PRD` (lock scope & acceptance criteria) → `# PROTOTYPE` (pick Color Hunt
   `palette_code` + icons, pass WCAG gates) → `# TEMPLATE` (freeze `theme.css`,
   tokens & layout shell) → `# IMPLEMENTASI` (build with tests & verification).

## Where things live

| Path | Purpose |
| --- | --- |
| `packages/color-mcp/` | colour server, presets, templates |
| `packages/icon-mcp/` | icon server, SVG packs, aliases |
| `skills/design-system/SKILL.md` | full design workflow |
| `docs/USAGE.md` | prompt and tool examples |
| `docs/SOURCES.md` | sources and licence obligations |
| `docs/DEPLOY.md` | VM / systemd / Docker deployment |

## Verification

```bash
npm run verify   # data integrity, offline
npm run smoke    # both servers over stdio + HTTP
npm run golden   # 10 design briefs + token snapshots
```
