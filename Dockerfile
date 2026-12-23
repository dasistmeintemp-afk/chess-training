# CoaChess: Web-App + Sync-Server (Node.js, ohne Fremdpakete)

# --- Server-Engine: Stockfish 19 aus dem offiziellen Quellcode (Tag sf_19, Commit geprüft) ---
# Zwei Varianten: AVX2 für neuere Prozessoren, SSE4.1 für ältere; der Server wählt beim Start die passende.
# Gleiches Basis-Image wie unten, damit die Laufzeit-Bibliotheken zusammenpassen.
FROM node:22-alpine AS stockfish
RUN apk add --no-cache g++ make curl git
RUN git clone --depth 1 --branch sf_19 https://github.com/official-stockfish/Stockfish /sf \
 && test "$(git -C /sf rev-parse HEAD)" = "edb0d9db6731067ec50ce619ff372b463bc4dd5d"
WORKDIR /sf/src
# Netz herunterladen (das Makefile prüft die Prüfsumme) und in die Programme einbauen
RUN make net
RUN make -j"$(nproc)" build ARCH=x86-64-avx2 && strip stockfish && mv stockfish /stockfish-avx2 && make objclean \
 && make -j"$(nproc)" build ARCH=x86-64-sse41-popcnt && strip stockfish && mv stockfish /stockfish-sse41
# Rauchtest: beide Programme finden in der Grundstellung einen Zug
RUN for b in /stockfish-avx2 /stockfish-sse41; do \
      out="$( (printf 'uci\nisready\nposition startpos\ngo depth 12\n'; sleep 5) | "$b")"; \
      echo "$out" | grep -q '^bestmove ' || { echo "$b liefert keinen Zug"; echo "$out" | tail -5; exit 1; }; \
    done

FROM node:22-alpine
LABEL org.opencontainers.image.source="https://github.com/dasistmeintemp-afk/chess-training" \
      org.opencontainers.image.description="CoaChess – Schach lernen mit Coach, Stockfish und Synchronisierung" \
      org.opencontainers.image.licenses="GPL-3.0-or-later"
WORKDIR /app
COPY server /app/server
COPY index.html manifest.webmanifest sw.js /app/public/
COPY css /app/public/css
COPY js /app/public/js
COPY engine /app/public/engine
COPY icons /app/public/icons
COPY sounds /app/public/sounds
# Server-Engine (siehe oben); libstdc++ brauchen die Stockfish-Programme
RUN apk add --no-cache libstdc++
COPY --from=stockfish /stockfish-avx2 /stockfish-sse41 /usr/local/bin/
COPY data/puzzles-index.json data/puzzles-r*.json data/threats.json data/lesson-practice.json data/repertoire.json data/explorer.json data/master-games.json /app/public/data/
# Starke Engine (optional in der App ladbar): offizielles Stockfish.js-Release, per SHA-256 geprüft
RUN mkdir -p /app/public/engine-full && cd /app/public/engine-full \
 && wget -q https://github.com/nmrugg/stockfish.js/releases/download/v19.0.1/stockfish-19.js \
 && wget -q https://github.com/nmrugg/stockfish.js/releases/download/v19.0.1/stockfish-19.wasm \
 && printf '%s  %s\n' 623ee70a10d6dc202375127b49e2e1822635f9ab07693ae7be28e50a787f6218 stockfish-19.js \
      a599d78d72e0722d8895be84aca8b492d12e8bba3cdfcbcbc4a64017888c6667 stockfish-19.wasm | sha256sum -c -
# PUID/PGID: der Server startet als root, übergibt /data an diesen Benutzer und läuft dann ohne Root-Rechte
# (99/100 = nobody/users wie bei Unraid üblich)
# ENGINE_THREADS: Kerne für die Server-Engine (leer = die Hälfte, 0 = aus), ENGINE_HASH_MB: Arbeitsspeicher dafür
ENV PORT=8080 DATA_DIR=/data PUBLIC_DIR=/app/public NODE_ENV=production PUID=99 PGID=100
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/api/health >/dev/null || exit 1
CMD ["node", "/app/server/server.mjs"]
