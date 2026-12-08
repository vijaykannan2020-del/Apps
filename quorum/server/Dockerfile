# Quorum server: plain Node, no packages to install.
FROM node:22-alpine
RUN apk add --no-cache tini
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY content ./content
ENV NODE_ENV=production PORT=8792 DATA_DIR=/app/data CONTENT_DIR=/app/content
USER node
EXPOSE 8792
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "src/server.mjs"]
