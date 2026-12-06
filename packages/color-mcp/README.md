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
          "contrastText": "#ffffff"
        }
      ]
    }
  ]
}
```

## Tools

| Tool | Input | Output |
| --- | --- | --- |
| `list_color_groups` | `include_samples?` | slug, judul, jumlah, URL |
| `get_palette` | `group`, `offset?`, `limit?` | daftar warna + metadata |
| `search_colors` | `query`, `limit?` | match lintas grup |
| `get_color` | `value` (hex/nama) | detail satu warna |
| `export_palette` | `group?`, `format` (`css`/`scss`/`tailwind`/`json`) | kode siap pakai |
| `list_templates` | — | daftar file template |
| `get_template` | `name` (`preview`/`css`/`scss`/`tailwind`) | isi file |

Contoh:

```json
{ "tool": "get_palette", "arguments": { "group": "brown", "limit": 20 } }
```

```json
{ "tool": "export_palette", "arguments": { "group": "brown", "format": "tailwind" } }
```

## Templates

- `templates/preview.html` — galeri interaktif (butuh HTTP server)
- `templates/palette.css` — CSS custom properties
- `templates/palette.scss` — variabel + map SCSS
- `templates/tailwind.config.cjs` — theme extension

Regenerate semuanya:

```bash
node ../../scripts/scrape-colors.mjs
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
