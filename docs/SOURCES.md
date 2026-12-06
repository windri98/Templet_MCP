# Sumber data & lisensi

## Warna

| Item | Nilai |
| --- | --- |
| Sumber | <https://html-color.codes> |
| Halaman | 22 keluarga: red, maroon, brown, tan, orange, peach, gold, yellow, lime, olive, green, teal, cyan, blue, navy, purple, magenta, pink, grey, silver, white, black |
| Yang disimpan | nama warna, hex, rgb (hsl + contrast dihitung lokal) |
| Jumlah | 1.165 warna |
| Lisensi data | Fakta nama/hex/rgb tidak dapat dihakciptakan. Markup, logo, dan branding halaman tetap milik html-color.codes dan **tidak** disalin ke repo ini. |

Contoh: halaman `brown` berisi 82 warna, dari `Brown #a52a2a` sampai
`Seashell #fff5ee`.

## Ikon

Semua pack diunduh dari **Iconify API** (<https://api.iconify.design>) dan
tetap memakai lisensi upstream masing-masing.

| Prefix | Pack | Ikon | Lisensi | Author |
| --- | --- | ---: | --- | --- |
| `simple-icons` | Simple Icons | 3.476 | CC0-1.0 | Simple Icons Collaborators |
| `logos` | SVG Logos | 2.093 | CC0-1.0 | Gil Barbara |
| `cib` | CoreUI Brands | 830 | CC0-1.0 | creativeLabs Łukasz Holeczek |
| `skill-icons` | Skill Icons | 400 | MIT | tandpfun |
| `devicon` | Devicon | 1.202 | MIT | konpa |
| `fa6-brands` | Font Awesome 6 Brands | 495 | CC-BY-4.0 | Dave Gandy |
| **Total** | **6 pack** | **8.496** | | |

URL lisensi lengkap tersimpan di
`packages/icon-mcp/data/brands/index.json` dan di setiap
`data/brands/<prefix>/index.json` (`licenseUrl`, `authorUrl`).

### Kewajiban atribusi

- **CC0-1.0** (Simple Icons, SVG Logos, CoreUI Brands) — tidak wajib atribusi,
  tetapi tetap etis untuk mencantumkan sumber.
- **MIT** (Skill Icons, Devicon) — sertakan copyright notice + izin MIT saat
  redistribusi paket ikon.
- **CC-BY-4.0** (Font Awesome 6 Brands) — **wajib atribusi**. Jika memakai ikon
  `fa6-brands`, cantumkan "Font Awesome by Dave Gandy —
  <https://fontawesome.com>" di dokumentasi/produk.

Merek dagang tetap milik pemiliknya. Penggunaan logo brand harus mengikuti
brand guideline masing-masing; repo ini hanya menyediakan file SVG.

## Kode

Kode repo ini MIT — lihat [`../LICENSE`](../LICENSE). Lisensi MIT **tidak**
berlaku untuk data/ikon pihak ketiga di atas.

## Menambah pack baru

```bash
# lihat kandidat
node -e "const c=require('./packages/icon-mcp/data/collections.json').collections; for(const [k,v] of Object.entries(c)) if(v.category==='Logos') console.log(k, v.total, v.license?.spdx)"

# unduh (butuh network)
node scripts/sync-icons.mjs lucide
```

Lalu tambahkan prefix ke array `PACKS` di `scripts/sync-icons.mjs`, ke
`PACK_ORDER` di `packages/icon-mcp/src/app.js`, dan ke `MONO_PACKS` bila pack
tersebut monokrom. Setelah itu `node scripts/verify.mjs` akan memastikan index,
lisensi, dan alias tetap valid.
