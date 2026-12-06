# Deploy di VM baru

Dua pilihan: **systemd + Node** (paling ringan) atau **Docker Compose**.
Keduanya menjalankan transport **Streamable HTTP** di `/mcp`.

| Service | Port | Health |
| --- | ---: | --- |
| color-mcp | 7330 | `GET /healthz` |
| icon-mcp | 7331 | `GET /healthz` |

## Opsi A — Node + systemd (disarankan)

### 1. Prasyarat

```bash
sudo apt update
sudo apt install -y git curl
# Node 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # harus >= 20.18
```

### 2. Clone & install

```bash
sudo useradd --system --home /opt/Templet_MCP --shell /usr/sbin/nologin templet
sudo git clone git@github.com:windri98/Templet_MCP.git /opt/Templet_MCP
cd /opt/Templet_MCP
sudo npm ci --omit=dev
sudo npm run verify
sudo chown -R templet:templet /opt/Templet_MCP
```

> Clone via HTTPS juga boleh:
> `sudo git clone https://github.com/windri98/Templet_MCP.git /opt/Templet_MCP`

### 3. Pasang unit

```bash
sudo cp deploy/templet-color-mcp.service /etc/systemd/system/
sudo cp deploy/templet-icon-mcp.service  /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now templet-color-mcp templet-icon-mcp
systemctl status templet-color-mcp --no-pager
```

Unit default bind ke `127.0.0.1` supaya tidak terbuka ke internet. Kalau agent
berjalan di mesin lain, ubah `Environment=HOST=127.0.0.1` menjadi `0.0.0.0`
**dan** batasi lewat firewall/reverse proxy.

### 4. Verifikasi

```bash
curl -s http://127.0.0.1:7330/healthz
curl -s http://127.0.0.1:7331/healthz
curl -s -X POST http://127.0.0.1:7330/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | head -c 400
```

### 5. Update

```bash
cd /opt/Templet_MCP
sudo git pull --ff-only
sudo npm ci --omit=dev
sudo systemctl restart templet-color-mcp templet-icon-mcp
```

## Opsi B — Docker Compose

```bash
git clone git@github.com:windri98/Templet_MCP.git
cd Templet_MCP
docker compose up -d --build
docker compose ps
curl -s http://127.0.0.1:7330/healthz
curl -s http://127.0.0.1:7331/healthz
```

Log:

```bash
docker compose logs -f --tail=100
```

Update:

```bash
git pull --ff-only
docker compose up -d --build
```

Image hanya berisi `packages/`, `node_modules` produksi, dan aset data. Tidak
ada proses build frontend.

## Opsi C — stdio saja (tanpa service)

Kalau agent (OpenCode/Claude) berjalan **di VM yang sama**, tidak perlu port:
cukup daftarkan path absolut `packages/*/src/server.js` seperti di
[`USAGE.md`](USAGE.md). Ini mode paling aman karena tidak ada listener network.

## Reverse proxy (opsional)

Jika perlu akses dari luar, taruh Nginx/Caddy di depan dan tetap bind service ke
`127.0.0.1`:

```nginx
location /color/mcp {
    proxy_pass http://127.0.0.1:7330/mcp;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_buffering off;
}
```

Tambahkan autentikasi (API key / mTLS) sebelum membuka ke publik — server ini
sendiri tidak punya auth.

## Troubleshooting

| Gejala | Penyebab umum |
| --- | --- |
| `EADDRINUSE` | port sudah dipakai; cek `ss -ltnp \| grep 733` |
| `Cannot find package` | `npm ci` belum dijalankan di root repo |
| Health 200 tapi tools kosong | client mengirim ke path salah; harus `/mcp` |
| Ikon 404 | pack belum diunduh; jalankan `node scripts/sync-icons.mjs` |
| systemd exit 200 | path Node salah; cek `which node` dan `ExecStart` |
