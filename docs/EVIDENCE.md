# Bukti provenance (REA)

Data di repo ini diturunkan dari dua situs sumber dan diverifikasi dengan
**REA** (`rea` MCP server, provider `rea-playwright-browser-scenario`). Capture
dilakukan pada 2026-12-06 (UTC) memakai Chromium 151 headless, viewport
1280×720.

## Capture yang disimpan

| Sumber | Evidence ID | Screenshot | SHA-256 screenshot |
| --- | --- | --- | --- |
| <https://html-color.codes/brown> | `ev_f34c01b2569e770a58812bc1e97939d977f89bfe5058e15a05124357b95d53f1` | `html-color-brown.png` | `21a5885034194c39558c1bc9cdf3084c11b5909fc4bfca4e68fcf2145bc4dd7b` |
| <https://icon-sets.iconify.design/> | `ev_50382dd2896b0aed701c40608e926a73f66241c658e569215fc6264955ca94b8` | `iconify-icon-sets.png` | `74d4074f114769f6bb58fb3ce9d697d9e976305f83f34ce3a22a9a6208a25f48` |

Metadata lengkap (durasi, versi browser, hash DOM, limitations) ada di
[`evidence/rea-evidence.json`](evidence/rea-evidence.json).

Screenshot:

![html-color.codes/brown](evidence/html-color-brown.png)

![icon-sets.iconify.design](evidence/iconify-icon-sets.png)

## Verifikasi yang dilakukan

1. **Jumlah warna brown.** DOM hasil capture berisi 174 atribut `data-hex`
   dengan **82 nilai unik**. `packages/color-mcp/data/palettes.json` juga
   mencatat `brown.count = 82`. Cocok.
2. **Cakupan warna.** Data berisi 22 grup / 1.165 warna; setiap grup punya
   `url` sumber dan `count` yang konsisten dengan array `colors`
   (dicek `npm run verify`).
3. **Ikon.** 8.496 file SVG di `packages/icon-mcp/icons/` cocok dengan total
   yang dideklarasikan di `data/brands/index.json` dan setiap
   `data/brands/<prefix>/index.json`. Semua file lolos cek `<svg>` +
   `xmlns` + `viewBox`.
4. **Lisensi.** Setiap pack membawa `license`, `licenseTitle`, `licenseUrl`,
   `author`, dan `authorUrl` yang diambil dari
   `data/collections.json` (bukan tebakan).
5. **Reproducible.** Menjalankan ulang `node scripts/scrape-colors.mjs`
   menghasilkan 22 grup / 1.165 warna dengan data dan template yang identik
   (hanya `fetchedAt` yang berubah).

## Batasan capture (dari REA)

- Urutan event mencerminkan urutan diterima provider, bukan kausalitas browser.
- Isi network hanya direkam jika diminta; capture ini tidak menyimpan body
  response.
- Platform/arsitektur host browser tidak teramati.
- Screenshot adalah viewport, bukan halaman penuh.

Batasan ini tidak memengaruhi klaim utama (nama warna + hex), karena angka
tersebut dibaca dari DOM dan dicocokkan dengan data terstruktur.

## Kenapa bundle DOM lengkap tidak di-commit

Bundle REA berisi ±2,1 MB termasuk DOM mentah dan base64 screenshot. Yang
disimpan di repo hanya:

- screenshot PNG (bukti visual),
- ringkasan metadata + hash + evidence ID,
- hasil verifikasi di dokumen ini.

DOM mentah tidak di-commit untuk menjaga ukuran repo dan menghormati markup
situs sumber. Bundle lengkap tetap bisa di-export ulang dari sesi REA.

## Cara mereproduksi

```bash
# 1. Regenerate data dari sumber
npm run scrape:colors
npm run sync:icons

# 2. Cek integritas offline
npm run verify

# 3. Tes kedua server (stdio + HTTP)
npm run smoke
```

Untuk capture ulang dengan REA, jalankan `capture_browser_scenario` pada URL di
tabel dengan `capture.at_end = ["screenshot","dom","url"]`, lalu bandingkan
`data-hex` unik dengan `palettes.json`.
