import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import type { Antwort, Song } from '../shared/typen';
import { hoerprobe, sendeAudio } from './audio';
import { Regelfehler, Spiel } from './spiel';

const PORT = Number(process.env.PORT) || 4242;
const WURZEL = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(WURZEL, '../dist');
const songs = JSON.parse(fs.readFileSync(process.env.SONGS ?? path.join(WURZEL, 'songs.json'), 'utf8')) as Song[];

interface Raum {
  spiel: Spiel;
  host: Socket | null;
  handys: Map<string, Socket>;
  zuletzt: number;
}
const raeume = new Map<string, Raum>();
const ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function neuerRaum(): Raum {
  // Vor dem Abweisen erst die Räume räumen, in denen nie jemand war
  if (raeume.size >= 200) for (const [c, r] of raeume) if (!r.host && !r.spiel.spieler.length) raeume.delete(c);
  if (raeume.size >= 200) throw new Regelfehler('Gerade sind zu viele Räume offen. Versuch es später noch mal.');
  let code: string;
  do code = Array.from({ length: 4 }, () => ZEICHEN[Math.floor(Math.random() * ZEICHEN.length)]).join('');
  while (raeume.has(code));
  const raum = { host: null, handys: new Map(), zuletzt: Date.now() } as unknown as Raum;
  raum.spiel = new Spiel(code, songs, () => sende(raum));
  raeume.set(code, raum);
  return raum;
}

/* Räume auf die Platte sichern: Wird das Fenster aus Versehen geschlossen, geht es nach dem Neustart weiter */
const SICHERUNG = process.env.SICHERUNG ?? path.join(WURZEL, `../.raeume${PORT === 4242 ? '' : `-${PORT}`}.json`);
let sicherTimer: ReturnType<typeof setTimeout> | null = null;
function sichere() {
  sicherTimer = null;
  const daten = [...raeume.values()].filter((r) => r.spiel.spieler.length).map((r) => ({ zuletzt: r.zuletzt, spiel: r.spiel.sichern() }));
  try {
    fs.writeFileSync(SICHERUNG + '.neu', JSON.stringify(daten));
    fs.renameSync(SICHERUNG + '.neu', SICHERUNG);
  } catch (e) {
    console.error('Spielstand nicht gesichert:', (e as Error).message);
  }
}
type Gesichert = { zuletzt: number; spiel: ReturnType<Spiel['sichern']> };
function leseSicherung(): Gesichert[] {
  if (!fs.existsSync(SICHERUNG)) return [];
  try {
    return JSON.parse(fs.readFileSync(SICHERUNG, 'utf8')) as Gesichert[];
  } catch (e) {
    console.error('Alte Spielstände sind nicht lesbar:', (e as Error).message);
    fs.renameSync(SICHERUNG, SICHERUNG + '.kaputt');
    return [];
  }
}
for (const d of leseSicherung()) {
  // Jeder Raum für sich: Ein kaputter darf die anderen nicht mitreißen
  try {
    if (Date.now() - d.zuletzt > 12 * 3600_000) continue;
    const raum = { host: null, handys: new Map(), zuletzt: d.zuletzt } as unknown as Raum;
    raum.spiel = Spiel.lade(d.spiel, songs, () => sende(raum));
    raeume.set(d.spiel.code, raum);
  } catch (e) {
    console.error('Ein alter Raum ließ sich nicht laden:', e);
  }
}
for (const ende of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
  process.on(ende, () => {
    sichere();
    process.exit(0);
  });

function sende(raum: Raum) {
  // Beim Laden meldet sich das Spiel schon, bevor es im Raum steht
  if (!raum.spiel) return;
  raum.zuletzt = Date.now();
  sicherTimer ??= setTimeout(sichere, 400);
  raum.host?.emit('stand', raum.spiel.sicht({ host: true }));
  for (const [id, s] of raum.handys) s.emit('stand', raum.spiel.sicht({ spieler: id }));
  // Den nächsten Song schon laden, damit nach „Weiter“ keine Pause entsteht
  const naechster = raum.spiel.stapel.at(-1);
  // Erst der laufende, dann der nächste: Bei langsamem Netz würden sie sich sonst gegenseitig ausbremsen
  const { song } = raum.spiel;
  if (raum.spiel.laeuft && song) hoerprobe(song).then(() => naechster && hoerprobe(naechster)).catch(() => {});
}

setInterval(() => {
  for (const [code, r] of raeume)
    if (!r.host && !r.handys.size && Date.now() - r.zuletzt > 3 * 3600_000) {
      r.spiel.schliesse();
      raeume.delete(code);
    }
}, 600_000).unref();

/* ---------- HTTP ---------- */

function wlanAdresse(): string | null {
  const alle = Object.entries(os.networkInterfaces()).flatMap(([name, l]) =>
    (l ?? []).filter((x) => x.family === 'IPv4' && !x.internal && !x.address.startsWith('169.254')).map((x) => ({ name, ip: x.address })),
  );
  return (alle.find((x) => x.name === 'en0') ?? alle.find((x) => x.name.startsWith('en')) ?? alle[0])?.ip ?? null;
}

const ART: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  let pfad: string;
  try {
    pfad = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (pfad === '/api/info') {
    const ip = wlanAdresse();
    res.writeHead(200, { 'content-type': ART['.json'], 'cache-control': 'no-store' });
    res.end(JSON.stringify({ hipster: true, wlan: ip && `http://${ip}:${PORT}` }));
    return;
  }
  const a = /^\/audio\/([A-Z]{4})\/([0-9a-f]{24})$/.exec(pfad);
  if (a) {
    const spiel = raeume.get(a[1]!)?.spiel;
    if (!spiel?.song || spiel.audio !== a[2]) res.writeHead(404).end();
    else void sendeAudio(spiel.song, req, res, () => { if (spiel.audio === a[2]) spiel.setzePause('ton'); });
    return;
  }
  const datei = path.join(DIST, pfad);
  const gibt = datei.startsWith(DIST + path.sep) && fs.existsSync(datei) && fs.statSync(datei).isFile();
  if (!gibt && path.extname(pfad)) {
    res.writeHead(404).end();
    return;
  }
  const ziel = gibt ? datei : path.join(DIST, 'index.html');
  res.writeHead(200, {
    'content-type': ART[path.extname(ziel)] ?? 'application/octet-stream',
    'cache-control': pfad.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  fs.createReadStream(ziel).on('error', () => res.end()).pipe(res);
});

/* ---------- Socket.IO ---------- */

const io = new Server(server, { pingInterval: 5000, pingTimeout: 6000, maxHttpBufferSize: 20_000 });
type Daten = Record<string, unknown>;
const text = (x: unknown) => (typeof x === 'string' ? x.slice(0, 100) : '');
const zahl = (x: unknown) => (typeof x === 'number' ? x : NaN);

io.on('connection', (socket) => {
  let raum: Raum | null = null;
  let ich: string | null = null; // Spieler-ID, null = Host

  /** Meldet eine Aktion an: prüft die Eingabe, fängt Regelfehler ab und antwortet immer. */
  const auf = (name: string, tue: (d: Daten) => object | void) =>
    socket.on(name, (d: unknown, antwort: unknown) => {
      const zurueck = typeof antwort === 'function' ? (antwort as (a: Antwort) => void) : () => {};
      try {
        zurueck({ ok: true, ...tue(d && typeof d === 'object' ? (d as Daten) : {}) });
      } catch (e) {
        if (!(e instanceof Regelfehler)) console.error(name, e);
        zurueck({ ok: false, fehler: e instanceof Regelfehler ? e.message : 'Das hat nicht geklappt.' });
      }
    });
  const fehler = (t: string): never => {
    throw new Regelfehler(t);
  };
  const alsHost = () => (raum && raum.host === socket ? raum : fehler('Das darf nur der Host.'));
  const alsSpieler = () => (raum && ich && raum.handys.get(ich) === socket ? { spiel: raum.spiel, id: ich } : fehler('Du bist nicht verbunden.'));

  const verlasse = () => {
    if (!raum) return;
    if (raum.host === socket) {
      raum.host = null;
      if (raum.spiel.laeuft && !raum.spiel.pause) raum.spiel.setzePause('host');
      raum.zuletzt = Date.now();
    } else if (ich && raum.handys.get(ich) === socket) {
      raum.handys.delete(ich);
      raum.spiel.setzeVerbunden(ich, false);
      // Ohne ein einziges Handy soll das Spiel nicht allein weiterlaufen
      if (!raum.handys.size && raum.spiel.laeuft && !raum.spiel.pause) raum.spiel.setzePause('leer');
    }
    raum = null;
    ich = null;
  };

  const werdeHost = (r: Raum) => {
    verlasse();
    if (r.host && r.host !== socket) {
      r.host.emit('ersetzt');
      if (r.spiel.laeuft && !r.spiel.pause) r.spiel.setzePause('host');
    }
    raum = r;
    r.host = socket;
    sende(r);
    return { code: r.spiel.code, token: r.spiel.hostToken };
  };
  const werdeSpieler = (r: Raum, id: string, token: string) => {
    if (raum !== r || ich !== id) verlasse();
    const alt = r.handys.get(id);
    if (alt && alt !== socket) alt.emit('ersetzt');
    raum = r;
    ich = id;
    r.handys.set(id, socket);
    r.spiel.setzeVerbunden(id, true);
    if (r.spiel.pause === 'leer') r.spiel.setzePause(r.host ? null : 'host');
    sende(r);
    return { code: r.spiel.code, id, token };
  };

  auf('host:neu', () => {
    // Die erste Antwort ging verloren: Der noch leere Raum von eben ist gemeint
    if (raum?.host === socket && !raum.spiel.spieler.length) return { code: raum.spiel.code, token: raum.spiel.hostToken };
    return werdeHost(neuerRaum());
  });
  auf('host:zurueck', (d) => {
    const r = raeume.get(text(d.code));
    if (!r || r.spiel.hostToken !== d.token) return fehler('Diesen Raum gibt es nicht mehr.');
    return werdeHost(r);
  });
  auf('host:einstellungen', (d) => alsHost().spiel.setzeEinstellungen({
    auswahl: d.auswahl,
    chipLeicht: d.chipLeicht,
    ziel: d.ziel === undefined ? undefined : zahl(d.ziel),
  }));
  auf('host:start', () => alsHost().spiel.starte());
  auf('host:entfernen', (d) => {
    const r = alsHost();
    const id = text(d.id);
    const s = r.handys.get(id);
    r.handys.delete(id);
    s?.emit('entfernt');
    r.spiel.entferne(id);
  });
  auf('host:pause', (d) => alsHost().spiel.setzePause(d.an ? 'hand' : null));
  auf('host:nochmal', () => alsHost().spiel.nochmal());
  auf('host:abbrechen', () => alsHost().spiel.brichAb());
  auf('host:gibweiter', (d) => alsHost().spiel.gibWeiter(zahl(d.nr)));
  auf('host:weiter', (d) => alsHost().spiel.weiter(zahl(d.nr)));
  auf('host:ton', (d) => {
    const { spiel } = alsHost();
    if (d.laeuft) spiel.tonLaeuft(text(d.audio));
    else spiel.tonKaputt(text(d.audio));
  });

  auf('raum:pruefen', (d) => {
    const r = raeume.get(text(d.code).toUpperCase());
    if (!r) return fehler('Diesen Raum gibt es nicht. Prüf den Code auf dem Bildschirm.');
    return { farben: r.spiel.spieler.map((s) => s.farbe), laeuft: r.spiel.phase !== 'LOBBY' };
  });
  auf('spieler:beitreten', (d) => {
    const r = raeume.get(text(d.code).toUpperCase());
    if (!r) return fehler('Diesen Raum gibt es nicht. Prüf den Code auf dem Bildschirm.');
    // Die erste Antwort ging im Funkloch verloren: einfach den Platz noch mal nennen
    const schon = raum === r && ich && r.spiel.spieler.find((s) => s.id === ich);
    if (schon) return werdeSpieler(r, schon.id, schon.tokens.at(-1)!);
    // Verbindung riss vor der Antwort ab: Dasselbe Handy bekommt seinen Platz wieder
    const kennung = text(d.kennung);
    const mein = kennung.length >= 20 && r.spiel.spieler.find((s) => s.tokens.includes(kennung));
    if (mein) return werdeSpieler(r, mein.id, kennung);
    const s = r.spiel.tritBei(text(d.name), text(d.farbe), kennung.length >= 20 ? kennung : undefined);
    return werdeSpieler(r, s.id, s.tokens.at(-1)!);
  });
  auf('spieler:zurueck', (d) => {
    const r = raeume.get(text(d.code).toUpperCase());
    const s = r?.spiel.spieler.find((x) => x.tokens.includes(text(d.token)));
    if (!r || !s) return fehler('Dein Platz ist nicht mehr da. Tritt neu bei.');
    const token = text(d.token);
    if (s.tokens.at(-1) !== token) {
      // Ein neueres Handy hat den Platz übernommen. Das alte darf nur auf ausdrücklichen Wunsch zurück.
      if (!d.holen && r.handys.has(s.id) && r.handys.get(s.id) !== socket) {
        socket.emit('ersetzt');
        return fehler('Dein Platz läuft auf einem anderen Handy.');
      }
      s.tokens = [...s.tokens.filter((t) => t !== token), token];
    }
    return werdeSpieler(r, s.id, token);
  });
  auf('spieler:farbe', (d) => { const { spiel, id } = alsSpieler(); spiel.setzeFarbe(id, text(d.farbe)); });
  auf('zug:entwurf', (d) => {
    const { spiel, id } = alsSpieler();
    spiel.entwurf(id, zahl(d.nr), {
      luecke: d.luecke === undefined ? undefined : d.luecke === null ? null : zahl(d.luecke),
      titel: d.titel === undefined ? undefined : text(d.titel),
      interpret: d.interpret === undefined ? undefined : text(d.interpret),
    });
  });
  auf('zug:bestaetigen', (d) => {
    const { spiel, id } = alsSpieler();
    spiel.bestaetige(id, zahl(d.nr), { luecke: zahl(d.luecke), titel: text(d.titel), interpret: text(d.interpret) });
  });
  auf('zug:ueberspringen', (d) => { const { spiel, id } = alsSpieler(); spiel.ueberspringe(id, zahl(d.nr)); });
  auf('zug:einspruch', (d) => { const { spiel, id } = alsSpieler(); spiel.erhebeEinspruch(id, zahl(d.nr), zahl(d.luecke)); });
  auf('zug:passen', (d) => { const { spiel, id } = alsSpieler(); spiel.passe(id, zahl(d.nr)); });
  auf('zug:weiter', (d) => { const { spiel, id } = alsSpieler(); spiel.weiter(zahl(d.nr), id); });

  socket.on('disconnect', verlasse);
});

server.on('error', (e: NodeJS.ErrnoException) => {
  console.log(e.code === 'EADDRINUSE' ? `Port ${PORT} ist belegt. Läuft Hipster schon? Dann kannst du dieses Fenster schließen.` : e.message);
  process.exit(1);
});
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Hipster läuft mit ${songs.length} Songs.\n  Bildschirm: http://localhost:${PORT}/\n  Handys:     http://${wlanAdresse() ?? 'kein-wlan'}:${PORT}/\nDieses Fenster offen lassen, solange ihr spielt.`);
});
