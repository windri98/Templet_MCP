# Rencana & keputusan

Dokumen ini merangkum lingkup yang disepakati sebelum implementasi, supaya
perubahan berikutnya tidak menggeser arah.

## Tujuan

Membuat satu repo git berisi **template library untuk agent AI**, diakses
melalui MCP, dengan dua domain:

1. **Warna** — data dari <https://html-color.codes> (contoh acuan: halaman
   `brown`), lengkap 22 keluarga.
2. **Ikon** — data dari <https://icon-sets.iconify.design> / Iconify API,
   dikelompokkan per brand pack.

Repo harus bisa di-deploy di VM baru (stdio untuk agent lokal, HTTP untuk
service) dan siap di-push ke `github.com/windri98/Templet_MCP`.

## Keputusan

| Topik | Keputusan | Alasan |
| --- | --- | --- |
| Bentuk "cloning" | Ekstraksi **data faktual + template sendiri**, bukan mirror HTML | Stabil, kecil, tidak melanggar hak cipta markup |
| Scope ikon | **6 pack, 8.496 ikon** (Simple Icons, SVG Logos, CoreUI, Skill Icons, Devicon, FA6 Brands) | Cakupan brand luas, ukuran repo masih wajar (~45 MB) |
| Transport | **stdio** (default) + **Streamable HTTP** (stateless) | stdio untuk client lokal, HTTP untuk systemd/Docker |
| Deploy | **systemd + Docker Compose** + panduan | Sesuai rencana VM baru |
| Push | **SSH** (`git@github.com:windri98/Templet_MCP.git`) | Key sudah terautentikasi; HTTPS butuh token |
| Verifikasi | `verify.mjs` (offline) + `smoke.mjs` (stdio & HTTP) | Bisa dijalankan ulang di CI/VM |
| Provenance | Capture REA + screenshot + hash, DOM mentah tidak di-commit | Bukti cukup, repo tetap ramping |

## Kriteria selesai

- [x] `color-mcp` & `icon-mcp` punya `package.json`, README, data, template.
- [x] Semua tool berfungsi via stdio dan HTTP.
- [x] 22 grup / 1.165 warna; 6 pack / 8.496 SVG; lisensi terisi.
- [x] `npm run verify` dan `npm run smoke` lulus.
- [x] Docs: arsitektur, sumber, pemakaian, deploy, evidence.
- [x] Contoh config OpenCode (lokal + remote) dan Claude Desktop.
- [x] Dockerfile, docker-compose, unit systemd.
- [x] `.gitignore`, `LICENSE`, commit awal, push ke `main`.

## Upgrade P0 (lapisan keputusan untuk AI)

Setelah audit awal, ditambahkan agar agent tidak perlu menebak:

- [x] Tag semantik warna (hue, warm/cool, lightness, muted/soft/vivid).
- [x] 20 preset tema + `recommend_palette` (brief/preset/hex → token UI).
- [x] `build_harmony` dan `check_contrast` (WCAG AA/AAA).
- [x] Alias brand + tag intent ikon (`postgres→postgresql`, `database`, `cloud`…).
- [x] `recommend_icons` dan `get_brand_kit` + filter `style` mono/color/wordmark.
- [x] `AGENTS.md` dan `skills/design-system/SKILL.md` sebagai kontrak kerja agent.
- [x] Verifikasi diperluas: preset, alias, tag, dan tool count.

## Upgrade P1/P2 (ergonomi agent & jaminan mutu)

- [x] `generate_theme` (CSS custom properties light + dark siap tempel, SCSS, Tailwind, W3C tokens + contrast gates).
- [x] Dedupe 984 hex unik di runtime (`search_colors`, `get_color`, `export_palette(unique=true)`, `list_color_groups`).
- [x] Output budget (`max_chars`, default 24.000 char / `TEMPLET_OUTPUT_BUDGET`), paging list & teks, dan guard SVG raksasa.
- [x] MCP prompts di kedua server (`design_palette`, `design_system`, `fix_contrast`, `pick_stack_icons`, `logo_wall`).
- [x] Golden tests 10 brief desain + snapshot token (`npm run golden`, `tests/golden/`).

## Di luar lingkup

- Mirror halaman HTML/CSS/JS situs sumber.
- Menambahkan seluruh 289 collection Iconify (bisa menyusul lewat
  `scripts/sync-icons.mjs`).
- Autentikasi/otorisasi HTTP (disarankan di reverse proxy).
- Scraping berkala otomatis (saat ini manual lewat script).
