# Cara pakai dari agent AI

## 1. Daftarkan MCP server

**OpenCode (stdio, lokal)** — salin [`../examples/opencode.json`](../examples/opencode.json):

```json
{
  "mcp": {
    "templet-color": {
      "type": "local",
      "command": ["node", "/opt/Templet_MCP/packages/color-mcp/src/server.js"]
    },
    "templet-icon": {
      "type": "local",
      "command": ["node", "/opt/Templet_MCP/packages/icon-mcp/src/server.js"]
    }
  }
}
```

**OpenCode (remote HTTP)** — salin
[`../examples/opencode.remote.json`](../examples/opencode.remote.json):

```json
{
  "mcp": {
    "templet-color": { "type": "remote", "url": "http://127.0.0.1:7330/mcp" },
    "templet-icon": { "type": "remote", "url": "http://127.0.0.1:7331/mcp" }
  }
}
```

**Claude Desktop** — salin
[`../examples/claude-desktop.json`](../examples/claude-desktop.json) ke
`claude_desktop_config.json`.

Setelah terdaftar, agent akan melihat tool dengan prefix server, misalnya
`templet-color_get_palette` dan `templet-icon_search_icons`.

## 2. Prompt yang bekerja baik

Sebutkan **tujuan + batasan + output** supaya agent memilih tool yang tepat.
Untuk hasil yang konsisten, suruh agent mengikuti
[`../skills/design-system/SKILL.md`](../skills/design-system/SKILL.md).

### Alur design system (disarankan)

1. `recommend_palette({brief})` → token `background/surface/border/text/muted/primary/accent`.
2. Cek `contrast`: `textOnBackground ≥ 7`, `primaryOnBackground ≥ 4.5`;
   bila gagal, pakai `check_contrast` → `suggestion.hex`.
3. `recommend_icons({intent})` atau `get_brand({brand})` untuk ikon.
4. Ekspor: `export_palette` / `get_icon` / `build_sprite`.

### Warna

> "Pilih tema untuk landing page kopi yang hangat dan cozy, pastikan teks
> lolos WCAG AA, lalu beri CSS variable-nya."

Alur:

1. `recommend_palette({brief:"coffee shop landing page, warm and cozy"})`
2. `check_contrast` hanya bila ada pasangan yang gagal
3. `list_presets({tag:"warm"})` bila ingin alternatif tema

> "Cari palet brown yang cocok untuk landing page kopi. Ambil 6 warna dengan
> kontras teks yang aman, lalu ekspor sebagai CSS custom properties."

Alur yang diharapkan:

1. `list_color_groups` → pilih `brown`
2. `get_palette({group:"brown"})` → 82 warna + `contrastText` + `tags`
3. `export_palette({group:"brown", format:"css"})` → kode siap tempel

> "Buat theme Tailwind dari palet navy dan gold, batasi 5 shade per grup."

```json
{ "tool": "export_palette", "arguments": { "group": "navy", "format": "tailwind" } }
```

### Ikon

> "Cari logo Docker dan GitHub, kasih SVG inline plus alternatif monokrom."

Alur:

1. `search_icons({query:"docker"})` → kandidat lintas pack + style
2. `get_brand({brand:"docker"})` → SVG terbaik + `alternatives`
3. `get_icon({collection:"simple-icons", name:"github", format:"jsx"})` bila
   target-nya React

> "Saya pakai Postgres, Tailwind, VSCode dan Kubernetes. Pilih ikon yang cocok
> untuk sidebar UI."

```json
{ "tool": "recommend_icons", "arguments": { "intent": "devops", "style": "mono", "limit": 8 } }
```

Alias otomatis: `postgres→postgresql`, `tailwind→tailwindcss`,
`vscode→visual-studio-code`, `k8s→kubernetes`. Untuk semua varian satu brand
pakai `get_brand_kit({brand:"github"})`.

> "Buat sprite SVG dari 12 ikon stack berikut: react, vue, svelte, …"

```json
{
  "tool": "build_sprite",
  "arguments": {
    "collection": "skill-icons",
    "names": ["react-dark", "vuejs-dark", "svelte", "nodejs-dark"]
  }
}
```

## 3. Kontrak output

- Tool `list_*`, `search_*`, `get_palette`, `get_color`, `get_brand`,
  `get_brand_kit`, `recommend_icons`, `recommend_palette`, `build_harmony`,
  `check_contrast`, `export_palette(format=json)` mengembalikan **JSON** di
  `content[0].text`.
- `export_palette(format=css|scss|tailwind)`, `get_template`, `get_icon`,
  `build_sprite` mengembalikan **teks mentah** (bukan JSON).
- Semua hasil deterministik dan offline; tidak ada panggilan network saat tool
  dipanggil.

## 4. Contoh pemakaian langsung (tanpa agent)

```bash
# stdio
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' \
  | node packages/color-mcp/src/server.js
```

```bash
# HTTP
curl -s http://127.0.0.1:7330/healthz
curl -s -X POST http://127.0.0.1:7330/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

## 5. Batasan

- `get_palette` default mengembalikan 200 warna; gunakan `offset`/`limit` untuk
  grup besar.
- `get_icon` hanya untuk pack yang sudah diunduh. Cek `list_brand_packs` dulu.
- `build_sprite` maksimal 200 ikon per panggilan.
- Ikon berwarna (Skill Icons, Devicon, SVG Logos) membawa `fill` sendiri; jika
  butuh monokrom, pakai `simple-icons` atau `cib`.
