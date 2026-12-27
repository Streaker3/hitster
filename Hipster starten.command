#!/bin/zsh
# Doppelklick startet Hipster und öffnet den Browser. Fenster schließen beendet das Spiel.
cd "$(dirname "$0")"
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"
export PORT="${PORT:-4242}"
URL="http://localhost:$PORT"
laeuft() { curl -sf -m 2 "$URL/api/info" 2>/dev/null | grep -q hipster; }
if laeuft; then echo "Hipster läuft schon."; open "$URL"; exit 0; fi
if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then echo "Ein anderes Programm benutzt gerade Port $PORT. Beende es oder starte so: PORT=4243 \"./Hipster starten.command\""; exit 1; fi
if ! command -v node >/dev/null; then echo "Node.js fehlt. Installier es von https://nodejs.org und versuch es noch mal."; exit 1; fi
if [ ! -x node_modules/.bin/vite ] || [ ! -x node_modules/.bin/tsx ]; then
  echo "Erster Start: Ich lade die Bausteine, das dauert einen Moment."
  npm install || { echo "Das hat nicht geklappt. Prüf die Internetverbindung und starte noch mal."; exit 1; }
fi
npm run build --silent || [ -f dist/index.html ] || { echo "Hipster ließ sich nicht bauen. Lösch den Ordner node_modules und starte noch mal."; exit 1; }
(for i in {1..40}; do laeuft && open "$URL" && break; sleep 0.25; done) &
exec caffeinate -di node_modules/.bin/tsx server/index.ts
