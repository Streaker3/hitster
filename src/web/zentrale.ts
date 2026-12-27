import { Peer, type DataConnection } from 'peerjs';
import songAdresse from '../../server/songs.json?url';
import { GUELTIG, starteRaeume, wuerfleCode, type Gesichert, type Leitung as Seite } from '../../server/raeume';
import { Regelfehler } from '../../server/spiel';
import type { Song } from '../../shared/typen';
import { merke } from '../netz';
import { NETZ, STILL, peerId, type Leitung, type Post } from './leitung';
import { halteBereit } from './musik';

/** Der Server im Browser des großen Bildschirms: ein Raum, die Regeln aus server/ und eine Leitung je Handy. */
type Ablage = { schluessel: string; raum: Gesichert };
const ABLAGE = 'hipster-raum';
const MAX_HANDYS = 40;
const MAX_POST = 20_000;

/** Gegenstück zu einem Gerät, so wie `verbinde` es erwartet */
function seite(emit: Seite['emit']) {
  const hoerer = new Map<string, (...a: unknown[]) => void>();
  const s: Seite = { on: (name, tue) => void hoerer.set(name, tue), emit };
  return { s, rufe: (name: string, ...a: unknown[]) => hoerer.get(name)?.(...a) };
}

export async function starteZentrale(bildschirm: Leitung) {
  /* Ist der Raum in einem anderen Tab offen, gibt der ihn erst ab */
  const funk = new BroadcastChannel('hipster-host');
  funk.postMessage('ich übernehme');
  await new Promise((ok) => setTimeout(ok, 250));

  const antwort = await fetch(songAdresse);
  if (!antwort.ok) throw new Error(`Songliste: ${antwort.status}`);
  const songs = (await antwort.json()) as Song[];

  const host = merke.lies<{ code: string; token: string }>('hipster-host');
  const alt = merke.lies<Ablage>(ABLAGE);
  const gilt = !!alt && !!host && alt.raum.spiel.code === host.code && alt.raum.spiel.hostToken === host.token && Date.now() - alt.raum.zuletzt < GUELTIG;
  const schluessel = gilt ? alt.schluessel : crypto.randomUUID();
  const { code, peer } = await meldeAn(gilt ? host.code : null, schluessel);

  /* ---------- Raum ---------- */

  let sicherUhr: ReturnType<typeof setTimeout> | null = null;
  const sichere = () => {
    if (sicherUhr) clearTimeout(sicherUhr);
    sicherUhr = null;
    const r = raeume.get(code);
    if (r) merke.setze(ABLAGE, { schluessel, raum: { zuletzt: r.zuletzt, spiel: r.spiel.sichern() } } satisfies Ablage);
  };
  let vergeben = false;
  const { raeume, verbinde, lade } = starteRaeume(songs, {
    geaendert({ spiel }) {
      sicherUhr ??= setTimeout(sichere, 400);
      halteBereit(spiel);
    },
    naechsterCode() {
      if (vergeben) throw new Regelfehler('Der Raum ist schon offen. Lade die Seite neu.');
      vergeben = true;
      return code;
    },
  });
  if (gilt) lade([alt.raum]);
  vergeben = raeume.has(code);

  /* ---------- Der Bildschirm selbst ---------- */

  // Kopien, sonst ändert sich der angezeigte Stand unter der Oberfläche weg
  const ich = seite((name, ...a) => { const kopie = structuredClone(a); queueMicrotask(() => bildschirm.melde(name, ...kopie)); });
  verbinde(ich.s);

  /* ---------- Handys ---------- */

  const handys = new Set<{ gehoert: number; weg: () => void }>();
  function handy(conn: DataConnection) {
    if (handys.size >= MAX_HANDYS) return conn.close();
    const schicke = (p: Post) => { if (conn.open) void conn.send(JSON.stringify(p)); };
    const { s, rufe } = seite((name, d) => schicke({ n: name, d }));
    const h = {
      gehoert: Date.now(),
      weg: () => {
        if (!handys.delete(h)) return;
        rufe('disconnect');
        conn.close();
      },
    };
    handys.add(h);
    conn.on('open', () => { h.gehoert = Date.now(); verbinde(s); });
    conn.on('data', (roh) => {
      h.gehoert = Date.now();
      if (typeof roh !== 'string' || roh.length > MAX_POST) return;
      let p: Post;
      try { p = JSON.parse(roh) as Post; } catch { return; }
      if (p?.p) return schicke({ p: 1 });
      // Den Raum steuert nur dieser Bildschirm, und „weg“ meldet die Leitung, nicht das Handy
      if (typeof p?.n !== 'string' || !/^(raum|spieler|zug):/.test(p.n)) return;
      rufe(p.n, p.d, (a: unknown) => schicke({ i: p.i, a }));
    });
    conn.on('close', h.weg);
    conn.on('error', h.weg);
  }
  peer.on('connection', handy);

  let zuletzt = Date.now();
  const puls = setInterval(() => {
    const jetzt = Date.now();
    // War der Rechner zugeklappt, sind nicht alle Handys weg, sondern er hat geschlafen
    if (jetzt - zuletzt > 5000) for (const h of handys) h.gehoert = jetzt;
    zuletzt = jetzt;
    for (const h of [...handys]) if (jetzt - h.gehoert > STILL) h.weg();
    // Reißt nur der Draht zum Vermittler ab, läuft das Spiel weiter. Neue Handys brauchen ihn aber.
    if (peer.disconnected && !peer.destroyed) peer.reconnect();
  }, 2000);

  /* ---------- Ende ---------- */

  function schliesse() {
    sichere();
    clearInterval(puls);
    removeEventListener('pagehide', sichere);
    funk.close();
    for (const r of raeume.values()) r.spiel.schliesse();
    for (const h of [...handys]) h.weg();
    if (sicherUhr) clearTimeout(sicherUhr);
    peer.destroy();
  }
  addEventListener('pagehide', sichere);
  funk.onmessage = () => { schliesse(); bildschirm.melde('ersetzt'); };

  return {
    schliesse,
    frage: (name: string, daten: object) => new Promise<unknown>((ok) => rufeKopie(ich.rufe, name, daten, ok)),
  };
}

const rufeKopie = (rufe: (n: string, ...a: unknown[]) => void, name: string, daten: object, ok: (x: unknown) => void) =>
  queueMicrotask(() => rufe(name, structuredClone(daten), (a: unknown) => ok(structuredClone(a))));

/** Beim Vermittler unter dem Raumcode anmelden. Neue Räume weichen auf einen anderen Code aus, alte warten auf ihren. */
async function meldeAn(fest: string | null, schluessel: string): Promise<{ code: string; peer: Peer }> {
  for (;;) {
    const code = fest ?? wuerfleCode();
    const peer = new Peer(peerId(code), { debug: 0, token: schluessel, config: NETZ });
    const ok = await new Promise<boolean>((fertig) => {
      peer.once('open', () => fertig(true));
      peer.once('error', () => fertig(false));
      setTimeout(() => fertig(false), 10_000);
    });
    if (ok) {
      peer.on('error', () => { /* Der Puls verbindet neu */ });
      return { code, peer };
    }
    peer.destroy();
    await new Promise((weiter) => setTimeout(weiter, fest ? 2000 : 800));
  }
}
