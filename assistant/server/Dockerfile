# Inbox assistant: Node + ffmpeg (desk recordings) + the Claude Code CLI (used with no tools, only to think and write).
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates tini ffmpeg && rm -rf /var/lib/apt/lists/*
ARG AGENTS_REFRESH=0
RUN npm install -g @anthropic-ai/claude-code && npm cache clean --force
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
ENV NODE_ENV=production PORT=8793 DATA_DIR=/app/data HOME=/tmp/home
RUN mkdir -p /app/data && chown 1000:1000 /app/data
USER node
EXPOSE 8793
HEALTHCHECK --interval=60s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8793/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "src/server.mjs"]
