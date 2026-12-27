import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import type { Song } from '../shared/typen';
import { hoerprobe, sendeAudio } from './audio';
import { starteRaeume, type Gesichert } from './raeume';

const PORT = Number(process.env.PORT) || 4242;
const WURZEL = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(WURZEL, '../dist');
const songs = JSON.parse(fs.readFileSync(process.env.SONGS ?? path.join(WURZEL, 'songs.json'), 'utf8')) as Song[];

const { raeume, verbinde, sichern, lade, raeumeAuf } = starteRaeume(songs, {
  geaendert({ spiel }) {
    sicherTimer ??= setTimeout(sichere, 400);
    // Den nächsten Song schon laden, damit nach „Weiter“ keine Pause entsteht
    const naechster = spiel.stapel.at(-1);
    // Erst der laufende, dann der nächste: Bei langsamem Netz würden sie sich sonst gegenseitig ausbremsen
    if (spiel.laeuft && spiel.song) hoerprobe(spiel.song).then(() => naechster && hoerprobe(naechster)).catch(() => {});
  },
});

/* Räume auf die Platte sichern: Wird das Fenster aus Versehen geschlossen, geht es nach dem Neustart weiter */
const SICHERUNG = process.env.SICHERUNG ?? path.join(WURZEL, `../.raeume${PORT === 4242 ? '' : `-${PORT}`}.json`);
let sicherTimer: ReturnType<typeof setTimeout> | null = null;
function sichere() {
  sicherTimer = null;
  try {
    fs.writeFileSync(SICHERUNG + '.neu', JSON.stringify(sichern()));
    fs.renameSync(SICHERUNG + '.neu', SICHERUNG);
  } catch (e) {
    console.error('Spielstand nicht gesichert:', (e as Error).message);
  }
}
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
lade(leseSicherung());
for (const ende of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
  process.on(ende, () => {
    sichere();
    process.exit(0);
  });

setInterval(raeumeAuf, 600_000).unref();

/* ---------- HTTP ---------- */

function wlanAdresse(): string | null {
  const alle = Object.entries(os.networkInterfaces()).flatMap(([name, l]) =>
    (l ?? []).filter((x) => x.family === 'IPv4' && !x.internal && !x.address.startsWith('169.254')).map((x) => ({ name, ip: x.address })),
  );
  return (alle.find((x) => x.name === 'en0') ?? alle.find((x) => x.name.startsWith('en')) ?? alle[0])?.ip ?? null;
}

const ART: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.mp3': 'audio/mpeg',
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
io.on('connection', verbinde);

server.on('error', (e: NodeJS.ErrnoException) => {
  console.log(e.code === 'EADDRINUSE' ? `Port ${PORT} ist belegt. Läuft Hitster schon? Dann kannst du dieses Fenster schließen.` : e.message);
  process.exit(1);
});
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Hitster läuft mit ${songs.length} Songs.\n  Bildschirm: http://localhost:${PORT}/\n  Handys:     http://${wlanAdresse() ?? 'kein-wlan'}:${PORT}/\nDieses Fenster offen lassen, solange ihr spielt.`);
});
