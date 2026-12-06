# color-mcp

MCP server untuk palet warna HTML. Data diambil dari
[html-color.codes](https://html-color.codes) dan disimpan lokal, jadi tidak
butuh network saat dipakai.

## Data

`data/palettes.json`:

```json
{
  "groupCount": 22,
  "colorCount": 1165,
  "groups": [
    {
      "slug": "brown",
      "title": "Brown",
      "url": "https://html-color.codes/brown",
      "count": 82,
      "colors": [
        {
          "name": "Brown",
          "slug": "brown",
          "hex": "#a52a2a",
          "rgb": { "r": 165, "g": 42, "b": 42 },
          "hsl": { "h": 0, "s": 59, "l": 41 },
          "contrastText": "#ffffff",
          "tags": ["red", "warm", "medium", "soft"]
        }
      ]
    }
  ]
}
```

## Tools

| Tool | Input | Output |
| --- | --- | --- |
| `list_colorhunt_tags` | — | 49 tag Color Hunt (18 warna + 31 koleksi) + jumlah palet |
| `browse_colorhunt` | `sort?`, `tags?`, `query?`, `offset?`, `limit?` | jelajah palet 4 warna kurasi gaya Color Hunt |
| `get_colorhunt_palette` | `code` | detail 4 warna + matriks kontras WCAG + CSS + saran tema |
| `list_color_groups` | `include_samples?` | slug, judul, jumlah, URL |
| `get_palette` | `group`, `offset?`, `limit?` | daftar warna + metadata |
| `search_colors` | `query?`, `tag?`, `limit?` | match lintas grup + tag semantik |
| `get_color` | `value` (hex/nama) | detail satu warna |
| `list_presets` | `tag?`, `limit?` | 20 tema terkurasi |
| `recommend_palette` | `brief?`, `preset?`, `base_color?`, `accent_color?`, `mode?` | token semantik + rasio WCAG |
| `generate_theme` | `brief?`, `preset?`, `base_color?`, `accent_color?`, `mode?`, `format?`, `include_dark?`, `prefix?`, `selector?` | CSS variables light+dark, SCSS, Tailwind, W3C tokens + contrast gates |
| `build_harmony` | `hex`, `scheme`, `count?` | complementary/analogous/triadic/… |
| `check_contrast` | `foreground`, `background`, `target?` | rasio + lolos AA/AAA + saran |
| `export_palette` | `group?`, `format` (`css`/`scss`/`tailwind`/`json`), `unique?`, `offset?`, `max_chars?` | kode siap pakai (paged) |
| `list_templates` | — | daftar file template |
| `get_template` | `name` (`preview`/`css`/`scss`/`tailwind`), `offset?`, `max_chars?` | isi file (paged) |

## Prompts

- `design_palette` — brief → `recommend_palette` → `generate_theme` + contrast gates.
- `design_system` — alur lengkap warna + ikon lintas kedua MCP server.
- `fix_contrast` — cek pasangan warna dan usulkan alternatif terdekat yang lolos WCAG.

## Dedupe & Output Budget

- **984 hex unik** dari 1.165 entri: `search_colors` otomatis dedupe per hex (`unique=true`) dan menyertakan `aliases`; `export_palette` mendukung `unique=true`.
- **Output budget**: default 24.000 karakter (`TEMPLET_OUTPUT_BUDGET` atau parameter `max_chars`); output panjang di-page lewat `nextOffset`.

Contoh:

```json
{ "tool": "get_palette", "arguments": { "group": "brown", "limit": 20 } }
```

```json
{ "tool": "export_palette", "arguments": { "group": "brown", "format": "tailwind" } }
```

```json
{ "tool": "recommend_palette", "arguments": { "brief": "coffee shop landing page, warm and cozy" } }
```

`recommend_palette` mengembalikan `tokens` (`background`, `surface`, `border`,
`text`, `muted`, `primary`, `accent`) dan `contrast` (rasio + status AA/AAA).
Gunakan `check_contrast` bila perlu mengejar target tertentu.

## Templates

- `templates/preview.html` — galeri interaktif (butuh HTTP server)
- `templates/palette.css` — CSS custom properties
- `templates/palette.scss` — variabel + map SCSS
- `templates/tailwind.config.cjs` — theme extension

Regenerate semuanya:

```bash
node ../../scripts/scrape-colors.mjs
node ../../scripts/scrape-colorhunt.mjs
```

## Menjalankan

```bash
# stdio (untuk MCP client)
node src/server.js

# HTTP service (port 7330)
PORT=7330 node src/http.js
```

Atau daftarkan di config MCP client:

```json
{
  "mcp": {
    "templet-color": {
      "type": "local",
      "command": ["node", "/opt/Templet_MCP/packages/color-mcp/src/server.js"],
      "enabled": true
    }
  }
}
```
