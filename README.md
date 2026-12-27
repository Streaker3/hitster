# Hipster

Song hören, Jahr schätzen, Karte in die eigene Zeitleiste legen. Der große Bildschirm spielt die Musik, die Handys sind die Fernbedienungen.

## Starten

Doppelklick auf `Hipster starten.command`. Der Browser öffnet http://localhost:4242, dort „Raum öffnen“. Alle anderen scannen den QR-Code. Computer und Handys müssen im selben WLAN sein.

Im Terminal geht es auch mit `npm install`, `npm run build`, `npm start`. Anderer Port: `PORT=5000 npm start`.

Leertaste am großen Bildschirm: Pause, bei der Auflösung Weiter. Schließt jemand das Fenster oder startet der Server neu, geht das Spiel an derselben Stelle weiter (`.raeume.json`, 12 Stunden gültig).

## Ohne Server im Browser

https://streaker3.github.io/hipster/ läuft ohne eigenen Server. Der große Bildschirm übernimmt dessen Arbeit, die Handys verbinden sich direkt mit ihm (WebRTC). Nur den ersten Kontakt vermittelt der kostenlose Dienst von PeerJS.

- Am besten sind alle im selben WLAN. Zwischen verschiedenen Netzen, etwa Mobilfunk und WLAN, klappt es oft, aber nicht immer.
- Chrome auf dem Mac fragt nach dem Zugriff auf das lokale Netzwerk. Den braucht es, damit die Handys durchkommen.
- Der Spielstand liegt im Browser des großen Bildschirms. Neu laden oder ein zweites Fenster öffnen macht nichts kaputt.
- Bauen mit `npm run build:web`, das Ergebnis liegt in `dist-web/`. Ein Push auf `main` veröffentlicht es.

## Regeln

- Jeder beginnt mit einer offenen Karte und 2 Chips, höchstens 5 Chips.
- Wer dran ist, hört den Song und legt die Karte davor, dazwischen oder dahinter. Gleiche Jahre: beide Seiten zählen.
- Titel und Interpret richtig getippt: +1 Chip. Kleine Tippfehler sind erlaubt. Mit „Leichter Chip“ in der Lobby reicht eins von beiden.
- 1 Chip: Song überspringen.
- Danach haben die anderen 10 Sekunden für „Einspruch!“ (1 Chip, andere Lücke). Lag die Karte falsch und der Einspruch richtig, wechselt sie den Besitzer. Passen bei gleichen Jahren mehrere Lücken, bekommt die Karte nur, wer zuerst gelegt hat.
- Wer zuerst 10 Karten hat, gewinnt. Die Zahl lässt sich in der Lobby ändern.
- Die Songs lassen sich in der Lobby nach Jahrzehnt, Musikrichtung und Sprache eingrenzen, auch mehrere zugleich.

## Songs pflegen

`songs/liste.txt` ist die Liste von Hand, die Regeln zur Schreibweise stehen oben in der Datei. Danach:

- `npm run songs` sucht zu jedem Eintrag die Hörprobe und schreibt `server/songs.json`. Bekanntes liegt im Zwischenspeicher, Neues dauert ein paar Sekunden je Song.
- `npm run songs:pruefen` vergleicht die Jahre mit MusicBrainz. Abweichungen sind Hinweise, entschieden wird von Hand.
- Die Musikrichtung kommt von iTunes, `songs/richtung.ts` ordnet sie zu. Dort lassen sich auch Ausnahmen eintragen.
- Falsche Aufnahme erwischt? In `songs/auswahl.json` die richtige iTunes-Nummer festlegen.

## Gut zu wissen

- Die Musik sind 30-Sekunden-Hörproben von Apple, sie laufen als Schleife und brauchen Internet. Für private Abende ist das gedacht. Wer das Spiel veröffentlichen will, muss vorher Apples Bedingungen und die Musikrechte klären.
- Der Handybildschirm kann während des Spiels ausgehen. Nach dem Entsperren verbindet er sich von selbst wieder. Ist kein einziges Handy mehr verbunden, hält das Spiel an.
- Handy leer oder neuer Gast? QR-Code und Adresse stehen auch während des Spiels unter „Pause“ und „Verwalten“. Wer denselben Namen eintippt, bekommt seinen Platz zurück.

## Aufbau

`shared/` Typen und Tippfehler-Erkennung, `server/` Räume (`raeume.ts`), Spielablauf und Ton, `src/web/` der Ersatz für den Server im Browser, `src/` Oberfläche (`wand.ts` malt die Plattenbrille, `Host.tsx` den großen Bildschirm, `Handy.tsx` die Handys), `tests/`. Prüfen mit `npm test` und `npm run check`.
