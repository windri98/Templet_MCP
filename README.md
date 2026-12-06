# Templet_MCP

Template library yang bisa dibaca **agent AI lewat MCP**. Setiap project punya
data terstruktur + MCP server sendiri, jadi agent bisa mencari, memilih, dan
mengekspor template tanpa scraping ulang.

Dua domain:

1. **Colour templates** — 1.165 warna dari 22 keluarga (red, brown, blue, …)
   lengkap dengan hex/RGB/HSL, plus output CSS, SCSS, Tailwind, dan preview.
2. **Brand icon templates** — 8.496 ikon SVG dari 6 pack brand (Simple Icons,
   SVG Logos, CoreUI Brands, Skill Icons, Devicon, Font Awesome Brands).

## Struktur

```
Templet_MCP/
├─ packages/
│  ├─ color-mcp/          # MCP server + data + template warna
│  └─ icon-mcp/           # MCP server + data + 8.496 SVG + template galeri
├─ scripts/
│  ├─ scrape-colors.mjs   # regenerate data warna
│  ├─ sync-icons.mjs      # download / tambah pack ikon
│  ├─ verify.mjs          # cek integritas data (offline)
│  └─ smoke.mjs           # tes kedua server (stdio + HTTP)
├─ deploy/                # unit systemd
├─ docs/                  # arsitektur, sumber, pemakaian, deploy, evidence
├─ examples/              # config OpenCode & Claude Desktop
├─ Dockerfile
├─ docker-compose.yml
└─ package.json           # npm workspaces
```

## Quick start

```bash
git clone git@github.com:windri98/Templet_MCP.git
cd Templet_MCP
npm ci
npm run verify        # validasi data tanpa network
npm run smoke         # tes tools & prompts via stdio + HTTP
npm run golden        # golden tests 10 brief desain + snapshot token
```

Jalankan satu server secara manual:

```bash
node packages/color-mcp/src/server.js      # stdio
node packages/icon-mcp/src/server.js       # stdio
node packages/color-mcp/src/http.js        # http://localhost:7330/mcp
node packages/icon-mcp/src/http.js         # http://localhost:7331/mcp
```

## MCP servers

| Server | Transport | Port | Tools | Prompts |
| --- | --- | ---: | --- | --- |
| `color-mcp` | stdio / Streamable HTTP | 7330 | `list_color_groups`, `get_palette`, `search_colors`, `get_color`, `list_presets`, `recommend_palette`, `generate_theme`, `build_harmony`, `check_contrast`, `export_palette`, `list_templates`, `get_template` | `design_palette`, `design_system`, `fix_contrast` |
| `icon-mcp` | stdio / Streamable HTTP | 7331 | `list_brand_packs`, `list_collections`, `search_icons`, `get_icon`, `get_brand`, `get_brand_kit`, `recommend_icons`, `build_sprite`, `list_templates`, `get_template` | `pick_stack_icons`, `logo_wall` |

Untuk agent, mulai dari [`AGENTS.md`](AGENTS.md) dan skill
[`skills/design-system/SKILL.md`](skills/design-system/SKILL.md). Urutannya:
pilih palet → cek kontras → pilih ikon → ekspor.

Contoh config:

- lokal stdio → [`examples/opencode.json`](examples/opencode.json)
- remote HTTP → [`examples/opencode.remote.json`](examples/opencode.remote.json)
- Claude Desktop → [`examples/claude-desktop.json`](examples/claude-desktop.json)

Ganti `/opt/Templet_MCP` dengan lokasi repo di VM kamu.

## Preview template

```bash
python3 -m http.server 8080
```

- `http://localhost:8080/packages/color-mcp/templates/preview.html`
- `http://localhost:8080/packages/icon-mcp/templates/gallery.html`

## Regenerate data

```bash
npm run scrape:colors          # 22 halaman html-color.codes
npm run sync:icons             # 6 pack brand dari Iconify
node scripts/sync-icons.mjs lucide   # tambah pack lain (lihat data/collections.json)
```

## Deploy

- Panduan lengkap: [`docs/DEPLOY.md`](docs/DEPLOY.md)
- Docker: `docker compose up -d --build`
- systemd: `deploy/templet-color-mcp.service`, `deploy/templet-icon-mcp.service`

Server HTTP bersifat stateless dan tidak punya auth — bind ke `127.0.0.1` dan
taruh reverse proxy + autentikasi jika perlu diakses dari luar.

## Dokumentasi

| Dokumen | Isi |
| --- | --- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | desain, alur data, keputusan |
| [`docs/SOURCES.md`](docs/SOURCES.md) | sumber + lisensi + kewajiban atribusi |
| [`docs/USAGE.md`](docs/USAGE.md) | contoh prompt & tool call untuk agent |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | VM baru: Node/systemd, Docker, reverse proxy |
| [`docs/EVIDENCE.md`](docs/EVIDENCE.md) | bukti capture REA + verifikasi |
| [`docs/PLAN.md`](docs/PLAN.md) | lingkup & kriteria selesai |

## Lisensi & atribusi

Kode repo ini MIT. Data warna adalah fakta (nama + nilai hex) dengan sumber
`html-color.codes`. Ikon tetap milik masing-masing project dan memakai lisensi
masing-masing — baca [`docs/SOURCES.md`](docs/SOURCES.md) sebelum
redistribusi. Khusus `fa6-brands` (CC-BY-4.0), atribusi wajib.
