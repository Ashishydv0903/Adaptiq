# Unified Multi-Stage Production Dockerfile for AdaptIQ (SPA + API + Socket.io)
FROM node:20-alpine AS client-builder
WORKDIR /build
COPY package*.json ./
COPY client/package*.json ./client/
COPY server/package*.json ./server/
RUN npm ci --workspace=client --include-workspace-root=false
COPY client ./client
ARG VITE_DEMO_MODE=true
ENV VITE_DEMO_MODE=${VITE_DEMO_MODE}
RUN npm --prefix client run build

FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
ENV SERVE_CLIENT_DIST=true
ENV PORT=5000

COPY package*.json ./
COPY server/package*.json ./server/
RUN npm ci --workspace=server --omit=dev --include-workspace-root=false

COPY server ./server
COPY --from=client-builder /build/client/dist ./client/dist

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/src/server.js"]
