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

### Warna

> "Cari palet brown yang cocok untuk landing page kopi. Ambil 6 warna dengan
> kontras teks yang aman, lalu ekspor sebagai CSS custom properties."

Alur yang diharapkan:

1. `list_color_groups` → pilih `brown`
2. `get_palette({group:"brown"})` → 82 warna + `contrastText`
3. `export_palette({group:"brown", format:"css"})` → kode siap tempel

> "Buat theme Tailwind dari palet navy dan gold, batasi 5 shade per grup."

```json
{ "tool": "export_palette", "arguments": { "group": "navy", "format": "tailwind" } }
```

### Ikon

> "Cari logo Docker dan GitHub, kasih SVG inline plus alternatif monokrom."

Alur:

1. `search_icons({query:"docker"})` → kandidat lintas pack
2. `get_brand({brand:"docker"})` → SVG terbaik + `alternatives`
3. `get_icon({collection:"simple-icons", name:"github", format:"jsx"})` bila
   target-nya React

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
  `export_palette(format=json)` mengembalikan **JSON** di `content[0].text`.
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
