# Arsitektur

Repo ini adalah **template library untuk agent AI**. Semua data disimpan lokal,
lalu diekspos lewat dua MCP server terpisah supaya agent bisa *discover* →
*query* → *export* tanpa scraping ulang.

```
┌─────────────────────────────┐     ┌─────────────────────────────┐
│  html-color.codes           │     │  api.iconify.design         │
│  22 halaman keluarga warna  │     │  289 collection, 6 diunduh  │
└──────────────┬──────────────┘     └──────────────┬──────────────┘
               │ scrape (sekali)                    │ sync (sekali)
               ▼                                    ▼
   packages/color-mcp/data/palettes.json   packages/icon-mcp/icons/<prefix>/*.svg
                                           packages/icon-mcp/data/brands/<prefix>/index.json
               │                                    │
               ▼                                    ▼
      ┌──────────────────┐                 ┌──────────────────┐
      │  color-mcp       │                 │  icon-mcp        │
      │  11 tools        │                 │  10 tools        │
      └────────┬─────────┘                 └────────┬─────────┘
               │ stdio / Streamable HTTP            │
               └────────────────┬───────────────────┘
                                ▼
                        Agent / MCP client
```

## Prinsip desain

1. **Data-first, bukan HTML-first.** Yang disimpan adalah fakta terstruktur
   (nama, hex, rgb, hsl; nama ikon, viewBox, SVG body) — bukan mirror halaman.
   Agent tidak perlu parsing HTML dan repo tetap kecil.
2. **Offline by default.** Setelah `npm install`, kedua server tidak butuh
   network. Script scrape/sync hanya untuk regenerasi.
3. **Dua transport, satu logika.** `src/app.js` mendaftarkan tools;
   `src/server.js` membungkusnya dengan stdio, `src/http.js` dengan Streamable
   HTTP. Tidak ada duplikasi tool.
4. **Stateless HTTP.** Setiap request HTTP membuat instance server baru
   (`sessionIdGenerator: undefined`, `enableJsonResponse: true`), jadi aman
   di-restart dan tidak menyimpan session di memori.
5. **Self-describing.** Setiap project punya README, template, dan metadata
   lisensi. Tool `list_templates` / `get_template` membuat agent bisa membaca
   contoh pemakaian tanpa membuka file di disk.

## Struktur direktori

```
Templet_MCP/
├─ packages/
│  ├─ color-mcp/
│  │  ├─ src/app.js          # definisi 11 tool
│  │  ├─ src/color.js        # matematika warna: HSL, kontras, harmony, theme
│  │  ├─ src/server.js       # entry stdio
│  │  ├─ src/http.js         # entry HTTP (port 7330)
│  │  ├─ data/palettes.json  # 22 grup / 1.165 warna
│  │  ├─ data/presets.json   # 20 tema terkurasi
│  │  └─ templates/          # css, scss, tailwind, preview.html
│  └─ icon-mcp/
│     ├─ src/app.js          # definisi 10 tool
│     ├─ src/server.js       # entry stdio
│     ├─ src/http.js         # entry HTTP (port 7331)
│     ├─ data/brands/        # index per pack + katalog 289 collection
│     ├─ data/aliases.json   # alias brand + tag intent
│     ├─ icons/<prefix>/     # 8.496 file SVG
│     └─ templates/          # gallery, sprite, react, USAGE.md
├─ scripts/
│  ├─ scrape-colors.mjs      # regenerate data warna
│  ├─ sync-icons.mjs         # unduh / tambah pack ikon
│  ├─ verify.mjs             # cek integritas data (offline)
│  └─ smoke.mjs              # tes stdio + HTTP end-to-end
├─ deploy/                   # unit systemd
├─ docs/                     # arsitektur, sumber, pemakaian, deploy, evidence
├─ examples/                 # config OpenCode & Claude
├─ skills/design-system/     # kontrak kerja agent (SKILL.md)
├─ AGENTS.md                 # aturan singkat untuk agent
├─ Dockerfile
└─ docker-compose.yml
```

## Permukaan tool

### color-mcp

| Tool | Fungsi |
| --- | --- |
| `list_color_groups` | daftar 22 keluarga + jumlah warna |
| `get_palette` | semua warna satu keluarga (offset/limit) |
| `search_colors` | cari nama/hex/rgb atau tag semantik (warm, dark, muted…) |
| `get_color` | lookup exact hex atau nama |
| `list_presets` | daftar 20 tema siap pakai + tag |
| `recommend_palette` | brief / preset / hex → token semantik + rasio WCAG |
| `build_harmony` | complementary, analogous, triadic, tetradic, split, monochrome |
| `check_contrast` | rasio dua warna + saran perbaikan |
| `export_palette` | hasilkan CSS / SCSS / Tailwind / JSON |
| `list_templates` | daftar template bawaan |
| `get_template` | baca isi template |

### icon-mcp

| Tool | Fungsi |
| --- | --- |
| `list_brand_packs` | pack yang tersedia offline + lisensi |
| `list_collections` | katalog 289 collection Iconify, tandai yang lokal |
| `search_icons` | pencarian semantik: alias brand + tag intent |
| `get_icon` | ambil SVG / data URI / JSX |
| `get_brand` | resolve nama/alias brand + filter `style` (mono/color/wordmark) |
| `get_brand_kit` | semua varian satu brand + rekomendasi UI |
| `recommend_icons` | pilih ikon untuk intent/stack (`database`, `cloud`, `payment`…) |
| `build_sprite` | gabungkan ≤200 ikon jadi `<symbol>` sprite |
| `list_templates` | daftar template bawaan |
| `get_template` | baca isi template |

## Alur regenerasi data

```bash
npm run scrape:colors     # fetch 22 halaman, tulis palettes.json + templates
npm run sync:icons        # unduh 6 pack dari Iconify, tulis index + lisensi
npm run verify            # validasi struktur tanpa network
npm run smoke             # tes tool via stdio dan HTTP
```

Script scrape menyimpan **hanya** nama, hex, dan rgb dari halaman; `hsl`,
`contrastText`, dan `tags` dihitung lokal supaya hasilnya deterministik. Script
sync menyimpan SVG body dan metadata lisensi dari `data/collections.json`.

## Keputusan yang disengaja

- **Kenapa bukan mirror HTML?** Mirror situs akan rapuh (berubah tiap deploy),
  besar, dan membawa masalah hak cipta. Data faktual + template sendiri lebih
  stabil dan langsung bisa dipakai agent.
- **Kenapa dua package, bukan satu?** Domain berbeda (warna vs ikon), ukuran
  berbeda (0,6 MB vs 45 MB), dan biasanya dipakai terpisah. Workspace npm
  menjaga satu `package-lock.json`.
- **Kenapa stdio tetap default?** Mayoritas MCP client (OpenCode, Claude
  Desktop) meluncurkan server lokal via stdio. HTTP hanya untuk deployment
  service.
