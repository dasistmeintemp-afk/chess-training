# Schachtrainer – statische Web-App in nginx
FROM nginx:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html manifest.webmanifest sw.js /usr/share/nginx/html/
COPY css /usr/share/nginx/html/css
COPY js /usr/share/nginx/html/js
COPY engine /usr/share/nginx/html/engine
COPY data/puzzles.json data/threats.json data/repertoire.json data/explorer.json data/master-games.json /usr/share/nginx/html/data/
COPY icons /usr/share/nginx/html/icons
EXPOSE 80
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
