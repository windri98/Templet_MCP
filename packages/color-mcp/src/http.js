#!/usr/bin/env node
/**
 * color-mcp — Streamable HTTP entry point (stateless).
 *
 * Endpoints:
 *   GET  /healthz  → liveness probe
 *   POST /mcp      → MCP JSON-RPC (Streamable HTTP, JSON responses)
 *
 * Env: HOST (default 0.0.0.0), PORT (default 7330).
 */
import { createServer as createHttpServer } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "./app.js";

const NAME = "templet-color-mcp";
const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 7330);

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, mcp-session-id, mcp-protocol-version, authorization",
  "access-control-expose-headers": "mcp-session-id",
};

const http = createHttpServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");

  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS).end();
    return;
  }

  if (url.pathname === "/healthz") {
    res.writeHead(200, { "content-type": "application/json", ...CORS });
    res.end(JSON.stringify({ ok: true, name: NAME, transport: "streamable-http" }));
    return;
  }

  if (url.pathname !== "/mcp") {
    res.writeHead(404, { "content-type": "application/json", ...CORS });
    res.end(JSON.stringify({ error: "not found", endpoints: ["/healthz", "/mcp"] }));
    return;
  }

  if (req.method !== "POST") {
    res.writeHead(405, { "content-type": "application/json", allow: "POST", ...CORS });
    res.end(JSON.stringify({ error: "method not allowed; POST JSON-RPC to /mcp" }));
    return;
  }

  for (const [key, value] of Object.entries(CORS)) res.setHeader(key, value);

  const server = createServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on("close", () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res);
  } catch (error) {
    if (!res.headersSent) {
      res.writeHead(500, { "content-type": "application/json", ...CORS });
      res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: String(error?.message || error) }, id: null }));
    } else {
      res.end();
    }
  }
});

http.listen(PORT, HOST, () => {
  console.log(`${NAME} listening on http://${HOST}:${PORT}/mcp (health: /healthz)`);
});
