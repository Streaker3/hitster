# Hitster

Song hören, Jahr schätzen, Karte in die eigene Zeitleiste legen. Der große Bildschirm spielt die Musik, die Handys sind die Fernbedienungen.

## Starten

Doppelklick auf `Hitster starten.command`. Der Browser öffnet http://localhost:4242, dort „Raum öffnen“. Alle anderen scannen den QR-Code. Computer und Handys müssen im selben WLAN sein.

Im Terminal geht es auch mit `npm install`, `npm run build`, `npm start`. Anderer Port: `PORT=5000 npm start`.

Starten geht am großen Bildschirm oder von jedem Handy aus, dort mit Rückfrage. Den eigenen Namen kann man bis dahin auf dem Handy ändern (Bleistift an der Begrüßung). Der Pfeil oben links führt aus der Lobby zurück zum Start, der Raum bleibt dabei offen.

Leertaste am großen Bildschirm: Pause, bei der Auflösung Weiter. Pause und Ton aus gibt es auch auf jedem Handy, oben rechts. Schließt jemand das Fenster oder startet der Server neu, geht das Spiel an derselben Stelle weiter (`.raeume.json`, 12 Stunden gültig).

## Im Browser

https://streaker3.github.io/hitster/ braucht zu Hause nichts Installiertes. Der große Bildschirm führt das Spiel und spielt die Musik, ein kleiner Server (Projekt `Spiele-Server`, Cloudflare) reicht die Nachrichten zwischen ihm und den Handys weiter. WLAN und Mobilfunk lassen sich mischen. Im selben WLAN verbinden sich Handys und Bildschirm zusätzlich direkt (`src/web/direkt.ts`): Alles läuft dann über beide Wege, das Schnellere zählt. Klappt das nicht, bleibt es beim Server.

- Der Spielstand liegt im Browser des großen Bildschirms. Neu laden oder ein zweites Fenster öffnen macht nichts kaputt.
- Bauen mit `npm run build:web`, das Ergebnis liegt in `dist-web/`. Ein Push auf `main` veröffentlicht es. Lokal geöffnet benutzt die Seite `npm run dev` aus dem Spiele-Server (Port 8787).

Die alte Adresse mit „hipster“ leitet weiter (Datei in der Startseite `streaker3.github.io`). Der Ordner hier und interne Kennungen heißen weiter so.

## Regeln

- Jeder beginnt mit einer offenen Karte und 2 Chips, höchstens 5 Chips.
- Wer dran ist, hört den Song und legt die Karte davor, dazwischen oder dahinter. Gleiche Jahre: beide Seiten zählen.
- Titel und Interpret richtig getippt: +1 Chip. Kleine Tippfehler sind erlaubt. Mit „Leichter Chip“ in der Lobby reicht eins von beiden.
- 1 Chip: Song überspringen.
- Danach haben die anderen 10 Sekunden für „Einspruch!“ (1 Chip, andere Lücke). In der Lobby lassen sich 5 bis 60 Sekunden einstellen. Lag die Karte falsch und der Einspruch richtig, wechselt sie den Besitzer. Passen bei gleichen Jahren mehrere Lücken, bekommt die Karte nur, wer zuerst gelegt hat.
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

## Farben und Klänge

Der Hintergrund bleibt im Spiel Pastell und nimmt nur einen Hauch von der Farbe dessen, der dran ist. Kräftig Grün oder Rot wird er erst nach dem Aufdecken (`grundton` in `src/bilanz.ts`). Die Effekte in `src/klang/` sind eigene kleine Sätze, eingespielt mit den Instrumentenaufnahmen aus GarageBand: `node songs/klaenge.mjs` spielt sie neu ein (`src/effekte.ts` spielt sie ab). Am Ende laufen die Songs, die der Sieger geholt hat. Rechts steht dann ein schiefes Haus, dessen Fenster im Takt des Songs in wechselnden Formen an- und ausgehen, links eine Lautsprecherbox (`src/lichter.ts`). Den Beat sucht `src/takt.ts` einmal je Song, danach gilt er bis zum Schluss.

## Am Ende nachhören

- Karten des Siegers am großen Bildschirm anklicken: Der Song läuft sofort.
- „Alle Songs“, am großen Bildschirm und auf jedem Handy: alles, was zu hören war, von Anfang bis Ende. Abgespielt wird immer am großen Bildschirm.
- Von selbst geht es mit dem nächsten Song weiter, drei Sekunden lang wird einer leiser und der andere lauter. Im Spiel gibt es diesen Übergang nicht.

Beginnt die Hörprobe im Spiel von vorn, wird sie kurz zurückgedreht wie eine Schallplatte (`src/scratch.ts`): Der Ton entsteht aus dem Song selbst, die Platten in der Brille drehen mit.

## Musik in der Lobby

„Groovy Funky Disco“ von Shane Ivers, https://www.silvermansound.com, Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), hier gekürzt und als Schleife geschnitten. Läuft auf dem großen Bildschirm auf der Startseite und in der Lobby, am Spielende nur ersatzweise (`src/lobbymusik.ts`). Im Spiel selbst steht auf Wunsch des Künstlers keine Nennung.
