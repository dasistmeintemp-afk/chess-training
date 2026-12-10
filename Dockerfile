# Schachtrainer: Web-App + Sync-Server (Node.js, ohne Fremdpakete)
FROM node:22-alpine
LABEL org.opencontainers.image.source="https://github.com/dasistmeintemp-afk/chess-training" \
      org.opencontainers.image.description="Offline-Schachtrainer mit Stockfish und Synchronisierung" \
      org.opencontainers.image.licenses="GPL-3.0-or-later"
WORKDIR /app
COPY server /app/server
COPY index.html manifest.webmanifest sw.js /app/public/
COPY css /app/public/css
COPY js /app/public/js
COPY engine /app/public/engine
COPY icons /app/public/icons
COPY data/puzzles.json data/threats.json data/repertoire.json data/explorer.json data/master-games.json /app/public/data/
ENV PORT=8080 DATA_DIR=/data PUBLIC_DIR=/app/public NODE_ENV=production
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/api/health >/dev/null || exit 1
CMD ["node", "/app/server/server.mjs"]
