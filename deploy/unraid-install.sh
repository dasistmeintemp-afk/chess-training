#!/bin/bash
# CoaChess (Schachtrainer) auf Unraid installieren oder aktualisieren (Web-App + Synchronisierung).
# Im Unraid-Terminal ausführen (oben rechts ">_" in der Weboberfläche):
#
#   curl -fsSL https://raw.githubusercontent.com/dasistmeintemp-afk/chess-training/main/deploy/unraid-install.sh | bash
#
# Optional:  ... | PORT=8090 bash              anderer Port (Standard 8088)
#            ... | INVITE_CODE=xyz bash        eigener Einladungscode für neue Konten
# Die Sync-Daten (Konten, Fortschritt) liegen in /mnt/user/appdata/schachtrainer/sync
# und bleiben bei jedem Update erhalten.
set -euo pipefail

REPO="dasistmeintemp-afk/chess-training"
NAME="schachtrainer"
IMAGE="ghcr.io/${REPO}:latest"
PORT="${PORT:-8088}"
DIR="${DIR:-/mnt/user/appdata/${NAME}}"
DATA="${DIR}/sync"
TEMPLATE_DIR="/boot/config/plugins/dockerMan/templates-user"
ICON="https://raw.githubusercontent.com/${REPO}/main/icons/icon-192.png"

mkdir -p "$DATA"

# Reste der alten nginx-Installation entfernen (die App steckt jetzt im Image)
for f in index.html manifest.webmanifest sw.js css js engine icons data nginx.conf; do rm -rf "${DIR:?}/$f"; done

# Einladungscode: übergeben, sonst den bisherigen behalten, sonst neu erzeugen
CODE_FILE="${DIR}/einladungscode.txt"
if [ -n "${INVITE_CODE:-}" ]; then echo "$INVITE_CODE" > "$CODE_FILE"
elif [ ! -s "$CODE_FILE" ]; then tr -dc 'a-z0-9' < /dev/urandom | head -c 10 > "$CODE_FILE"; echo >> "$CODE_FILE"; fi
INVITE_CODE="$(tr -d '[:space:]' < "$CODE_FILE")"
chmod 600 "$CODE_FILE"

# Daten gehören dem Unraid-Standardnutzer (nobody:users)
chown -R 99:100 "$DATA" 2>/dev/null || true

echo "==> Hole das aktuelle Image …"
if docker pull -q "$IMAGE" >/dev/null 2>&1; then
  RUN_IMAGE="$IMAGE"
else
  echo "    (Image nicht abrufbar – baue es direkt auf dem Server)"
  TMP="$(mktemp -d)"
  curl -fsSL "https://github.com/${REPO}/archive/refs/heads/main.tar.gz" | tar -xz -C "$TMP"
  SRC="$(find "$TMP" -mindepth 1 -maxdepth 1 -type d | head -n1)"
  docker build -q -t "${NAME}:local" "$SRC" >/dev/null
  rm -rf "$TMP"
  RUN_IMAGE="${NAME}:local"
fi

# Unraid-Vorlage, damit der Container im Docker-Tab normal bearbeitet und aktualisiert werden kann
if [ -d /boot/config ]; then
  mkdir -p "$TEMPLATE_DIR"
  cat > "${TEMPLATE_DIR}/my-${NAME}.xml" <<XML
<?xml version="1.0"?>
<Container version="2">
  <Name>${NAME}</Name>
  <Repository>${RUN_IMAGE}</Repository>
  <Registry>https://github.com/${REPO}/pkgs/container/chess-training</Registry>
  <Network>bridge</Network>
  <Shell>sh</Shell>
  <Privileged>false</Privileged>
  <Support>https://github.com/${REPO}</Support>
  <Project>https://github.com/${REPO}</Project>
  <Overview>CoaChess – Schach lernen mit Coach, offline mit Stockfish: Spielen mit Coach, Analyse, Puzzles, Eröffnungen, Endspiele – mit Synchronisierung zwischen Handy und Webseite.</Overview>
  <Category>Other:</Category>
  <WebUI>http://[IP]:[PORT:8080]/</WebUI>
  <Icon>${ICON}</Icon>
  <ExtraParams>--user 99:100</ExtraParams>
  <Config Name="WebUI-Port" Target="8080" Default="8088" Mode="tcp" Description="Port der Web-App" Type="Port" Display="always" Required="true" Mask="false">${PORT}</Config>
  <Config Name="Sync-Daten" Target="/data" Default="${DATA}" Mode="rw" Description="Konten und Fortschritt (bleibt bei Updates erhalten)" Type="Path" Display="always" Required="true" Mask="false">${DATA}</Config>
  <Config Name="Einladungscode" Target="INVITE_CODE" Default="" Mode="" Description="Code für neue Konten (leer = keine Registrierung)" Type="Variable" Display="always" Required="false" Mask="true">${INVITE_CODE}</Config>
  <Config Name="Engine-Kerne" Target="ENGINE_THREADS" Default="" Mode="" Description="Kerne für die Server-Engine (Stockfish 19). Leer = die Hälfte der Kerne, 0 = aus" Type="Variable" Display="always" Required="false" Mask="false">${ENGINE_THREADS:-}</Config>
  <Config Name="Engine-Speicher (MB)" Target="ENGINE_HASH_MB" Default="256" Mode="" Description="Arbeitsspeicher für die Server-Engine" Type="Variable" Display="advanced" Required="false" Mask="false">${ENGINE_HASH_MB:-256}</Config>
</Container>
XML
fi

echo "==> Starte den Container"
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" --restart unless-stopped \
  --user 99:100 \
  -p "${PORT}:8080" \
  -v "${DATA}:/data" \
  -e "INVITE_CODE=${INVITE_CODE}" \
  -e "ENGINE_THREADS=${ENGINE_THREADS:-}" -e "ENGINE_HASH_MB=${ENGINE_HASH_MB:-256}" \
  -l net.unraid.docker.managed=dockerman \
  -l "net.unraid.docker.webui=http://[IP]:[PORT:8080]/" \
  -l "net.unraid.docker.icon=${ICON}" \
  "$RUN_IMAGE" >/dev/null

sleep 2
IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}' || true)"
echo
if docker exec "$NAME" wget -qO- http://127.0.0.1:8080/api/health >/dev/null 2>&1; then
  echo "✅ Fertig! CoaChess läuft unter:  http://${IP:-<unraid-ip>}:${PORT}"
else
  echo "⚠️  Der Container antwortet noch nicht. Log ansehen mit:  docker logs ${NAME}"
fi
echo
echo "Einladungscode für neue Konten:  ${INVITE_CODE}"
echo "   (gespeichert in ${CODE_FILE}; ändern: Skript mit INVITE_CODE=neuercode erneut ausführen)"
echo
echo "Synchronisierung: In der App unter Einstellungen → Synchronisierung anmelden."
echo "   Webseite: Server-Adresse ist schon eingetragen. Android-App: deine HTTPS-Adresse eintragen."
if [ "$RUN_IMAGE" = "$IMAGE" ]; then
  echo "Updates: im Unraid-Docker-Tab „Nach Updates suchen“ oder dieses Skript erneut ausführen."
else
  echo "Updates: dieses Skript erneut ausführen."
fi
