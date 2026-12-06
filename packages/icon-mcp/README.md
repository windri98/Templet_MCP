# icon-mcp

MCP server untuk **brand icon pack** dalam format SVG. Semua ikon disimpan
lokal, jadi agent bisa mencari dan mengambil ikon tanpa network.

## Data

```
icons/<prefix>/<name>.svg              # file SVG siap pakai
data/brands/<prefix>/index.json        # metadata + daftar ikon
data/brands/index.json                 # ringkasan semua pack
data/collections.json                  # katalog 289 collection Iconify
data/aliases.json                      # alias brand + tag intent (database, cloud…)
```

Pack yang tersedia offline:

| Prefix | Pack | Ikon | Lisensi |
| --- | --- | ---: | --- |
| `simple-icons` | Simple Icons | 3.476 | CC0-1.0 |
| `logos` | SVG Logos | 2.093 | CC0-1.0 |
| `cib` | CoreUI Brands | 830 | CC0-1.0 |
| `skill-icons` | Skill Icons | 400 | MIT |
| `devicon` | Devicon | 1.202 | MIT |
| `fa6-brands` | Font Awesome 6 Brands | 495 | CC-BY-4.0 |

Detail atribusi: [`../../docs/SOURCES.md`](../../docs/SOURCES.md).

Contoh entri index:

```json
{
  "prefix": "simple-icons",
  "label": "Simple Icons",
  "total": 3476,
  "license": "CC0-1.0",
  "licenseUrl": "https://github.com/simple-icons/simple-icons/blob/develop/LICENSE.md",
  "icons": [
    { "name": "github", "file": "github.svg", "width": 24, "height": 24, "viewBox": "0 0 24 24" }
  ]
}
```

## Tools

| Tool | Input | Output |
| --- | --- | --- |
| `list_brand_packs` | — | pack lokal + jumlah + lisensi |
| `list_collections` | `query?`, `category?`, `limit?` | katalog Iconify, `local: true/false` |
| `search_icons` | `query`, `collection?`, `style?`, `limit?` | kandidat ikon + alias/intent |
| `get_icon` | `collection`, `name`, `format?` | SVG / data URI / JSX |
| `get_brand` | `brand`, `format?`, `style?` | SVG terbaik + alternatif |
| `get_brand_kit` | `brand`, `style?` | semua varian (color/mono/wordmark/dark/light) |
| `recommend_icons` | `intent`, `style?`, `limit?` | set ikon untuk satu stack/intent |
| `build_sprite` | `collection`, `names[]` | `<svg><symbol>…` |
| `list_templates` | — | daftar template |
| `get_template` | `name`, `offset?`, `max_chars?` | isi template (paged) |

## Prompts

- `pick_stack_icons` — pilih ikon untuk tech stack dengan style (`mono`/`color`/`wordmark`) dan cek lisensi.
- `logo_wall` — susun logo wall konsisten untuk halaman integrations / trusted by.

## Output Budget

Default 24.000 karakter (`TEMPLET_OUTPUT_BUDGET` atau `max_chars`):
- List (`list_collections`, `search_icons`) dipotong rapi dan menyertakan `truncated` / `nextOffset`.
- SVG yang melebihi budget di `get_icon` / `get_brand` mengembalikan `tooLarge: true`, path file lokal, dan `lighterAlternatives`.
- `build_sprite` menunda ikon yang melewati budget lewat komentar `<!-- deferred ... -->`.

Contoh:

```json
{ "tool": "get_brand", "arguments": { "brand": "docker" } }
```

```json
{ "tool": "get_brand", "arguments": { "brand": "postgres", "style": "color" } }
```

`postgres` otomatis dipetakan ke `postgresql`, `tailwind` ke `tailwindcss`,
`vscode` ke `visual-studio-code`/`vscode`, dan `k8s` ke `kubernetes`. Gunakan
`recommend_icons({intent:"database"})` untuk memilih satu set ikon, lalu
`get_brand_kit` bila butuh semua varian satu brand.

```json
{ "tool": "recommend_icons", "arguments": { "intent": "database", "limit": 6 } }
```

```json
{ "tool": "build_sprite", "arguments": { "collection": "simple-icons", "names": ["github", "docker"] } }
```

## Templates

- `templates/gallery.html` — galeri pencarian semua ikon (butuh HTTP server)
- `templates/sprite-example.html` — cara memakai sprite
- `templates/react-icon.jsx` — komponen React inline SVG
- `templates/USAGE.md` — contoh tool per tool

## Menjalankan

```bash
# stdio (untuk MCP client)
node src/server.js

# HTTP service (port 7331)
PORT=7331 node src/http.js
```

Regenerate / tambah pack:

```bash
node ../../scripts/sync-icons.mjs                 # 6 pack default
node ../../scripts/sync-icons.mjs lucide          # tambah pack lain
```

Script akan menulis ulang `icons/<prefix>/` dan `data/brands/<prefix>/index.json`
termasuk lisensi dari `data/collections.json`.
