#!/bin/bash
# Schachtrainer auf Unraid installieren oder aktualisieren.
# Im Unraid-Terminal ausführen (oben rechts ">_" in der Weboberfläche):
#
#   curl -fsSL https://raw.githubusercontent.com/dasistmeintemp-afk/chess-training/main/deploy/unraid-install.sh | bash
#
# Optional anderer Port:  ... | PORT=8090 bash
set -euo pipefail

REPO="dasistmeintemp-afk/chess-training"
NAME="schachtrainer"
PORT="${PORT:-8088}"
DIR="${DIR:-/mnt/user/appdata/${NAME}}"
TEMPLATE_DIR="/boot/config/plugins/dockerMan/templates-user"
ICON="https://raw.githubusercontent.com/${REPO}/main/icons/icon-192.png"

echo "==> Lade die aktuelle Version von GitHub …"
TMP="$(mktemp -d)"
curl -fsSL "https://github.com/${REPO}/archive/refs/heads/main.tar.gz" | tar -xz -C "$TMP"
SRC="$(find "$TMP" -mindepth 1 -maxdepth 1 -type d | head -n1)"

echo "==> Kopiere die App nach ${DIR}"
mkdir -p "$DIR"
rm -rf "${DIR:?}/"*
for f in index.html manifest.webmanifest sw.js css js engine icons; do cp -r "$SRC/$f" "$DIR/"; done
mkdir -p "$DIR/data" && cp "$SRC/data/puzzles.json" "$SRC/data/threats.json" "$SRC/data/repertoire.json" "$SRC/data/explorer.json" "$SRC/data/master-games.json" "$DIR/data/"
cp "$SRC/deploy/nginx.conf" "$DIR/nginx.conf"
rm -rf "$TMP"

# Unraid-Vorlage, damit der Container im Docker-Tab normal bearbeitet werden kann
if [ -d /boot/config ]; then
  mkdir -p "$TEMPLATE_DIR"
  cat > "${TEMPLATE_DIR}/my-${NAME}.xml" <<XML
<?xml version="1.0"?>
<Container version="2">
  <Name>${NAME}</Name>
  <Repository>nginx:alpine</Repository>
  <Registry>https://hub.docker.com/_/nginx</Registry>
  <Network>bridge</Network>
  <Shell>sh</Shell>
  <Privileged>false</Privileged>
  <Support>https://github.com/${REPO}</Support>
  <Project>https://github.com/${REPO}</Project>
  <Overview>Offline-Schachtrainer mit Stockfish: Spielen mit Coach, Analyse, Puzzles, Eröffnungen, Endspiele.</Overview>
  <Category>Other:</Category>
  <WebUI>http://[IP]:[PORT:80]/</WebUI>
  <Icon>${ICON}</Icon>
  <Config Name="WebUI-Port" Target="80" Default="8088" Mode="tcp" Description="Port der Web-App" Type="Port" Display="always" Required="true" Mask="false">${PORT}</Config>
  <Config Name="App-Dateien" Target="/usr/share/nginx/html" Default="${DIR}" Mode="ro" Description="Dateien der App" Type="Path" Display="advanced" Required="true" Mask="false">${DIR}</Config>
  <Config Name="nginx-Konfiguration" Target="/etc/nginx/conf.d/default.conf" Default="${DIR}/nginx.conf" Mode="ro" Description="Webserver-Konfiguration" Type="Path" Display="advanced" Required="true" Mask="false">${DIR}/nginx.conf</Config>
</Container>
XML
fi

echo "==> Starte den Container"
docker pull -q nginx:alpine >/dev/null
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" --restart unless-stopped \
  -p "${PORT}:80" \
  -v "${DIR}:/usr/share/nginx/html:ro" \
  -v "${DIR}/nginx.conf:/etc/nginx/conf.d/default.conf:ro" \
  -l net.unraid.docker.managed=dockerman \
  -l "net.unraid.docker.webui=http://[IP]:[PORT:80]/" \
  -l "net.unraid.docker.icon=${ICON}" \
  nginx:alpine >/dev/null

IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}' || true)"
echo
echo "✅ Fertig! Schachtrainer läuft unter:  http://${IP:-<unraid-ip>}:${PORT}"
echo
if command -v tailscale >/dev/null 2>&1; then
  echo "Tailscale gefunden. Für HTTPS (nötig zum Installieren/Offline-Nutzen auf dem Handy):"
  echo "   tailscale serve --bg ${PORT}"
  echo "Danach ist die App unter https://$(tailscale status --json 2>/dev/null | sed -n 's/.*\"DNSName\": *\"\([^\"]*\)\.\".*/\1/p' | head -n1 || true) erreichbar."
else
  echo "Hinweis: Zum Installieren und Offline-Nutzen auf dem Handy braucht die App HTTPS,"
  echo "z. B. über das Tailscale-Plugin (dann: tailscale serve --bg ${PORT}) oder einen Reverse-Proxy."
fi
echo "Update später: denselben Befehl einfach erneut ausführen."
