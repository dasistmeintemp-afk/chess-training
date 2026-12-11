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
COPY sounds /app/public/sounds
COPY data/puzzles.json data/threats.json data/repertoire.json data/explorer.json data/master-games.json /app/public/data/
# Starke Engine (optional in der App ladbar): offizielles Stockfish.js-Release, per SHA-256 geprüft
RUN mkdir -p /app/public/engine-full && cd /app/public/engine-full \
 && wget -q https://github.com/nmrugg/stockfish.js/releases/download/v19.0.1/stockfish-19.js \
 && wget -q https://github.com/nmrugg/stockfish.js/releases/download/v19.0.1/stockfish-19.wasm \
 && printf '%s  %s\n' 623ee70a10d6dc202375127b49e2e1822635f9ab07693ae7be28e50a787f6218 stockfish-19.js \
      a599d78d72e0722d8895be84aca8b492d12e8bba3cdfcbcbc4a64017888c6667 stockfish-19.wasm | sha256sum -c -
# PUID/PGID: der Server startet als root, übergibt /data an diesen Benutzer und läuft dann ohne Root-Rechte
# (99/100 = nobody/users wie bei Unraid üblich)
ENV PORT=8080 DATA_DIR=/data PUBLIC_DIR=/app/public NODE_ENV=production PUID=99 PGID=100
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/api/health >/dev/null || exit 1
CMD ["node", "/app/server/server.mjs"]
