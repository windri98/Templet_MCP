# syntax=docker/dockerfile:1
FROM node:22-alpine

WORKDIR /app

# Install workspace dependencies first so the layer is cached.
COPY package.json package-lock.json ./
COPY packages/color-mcp/package.json packages/color-mcp/
COPY packages/icon-mcp/package.json packages/icon-mcp/
RUN npm ci --omit=dev

COPY packages ./packages
COPY scripts ./scripts

ENV NODE_ENV=production
ENV HOST=0.0.0.0

# Default service: colour MCP on 7330. Override the command for icon-mcp.
ENV PORT=7330
EXPOSE 7330

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||7330)+'/healthz').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["node", "packages/color-mcp/src/http.js"]
