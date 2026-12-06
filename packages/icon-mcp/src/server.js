#!/usr/bin/env node
/**
 * icon-mcp — stdio entry point.
 *
 * MCP clients (OpenCode, Claude Desktop, …) launch this file and talk JSON-RPC
 * over stdin/stdout. For a long-running HTTP service use `src/http.js` instead.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./app.js";

const server = createServer();
await server.connect(new StdioServerTransport());
