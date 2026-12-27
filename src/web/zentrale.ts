import songAdresse from '../../server/songs.json?url';
import { GUELTIG, starteRaeume, wuerfleCode, type Gesichert, type Leitung as Seite } from '../../server/raeume';
import { Regelfehler } from '../../server/spiel';
import type { Song } from '../../shared/typen';
import { merke } from '../netz';
import { Direkt, KANN_DIREKT } from './direkt';
import { RELAIS, STILL, type Leitung, type Post } from './leitung';
import { halteBereit } from './musik';

/** Der Server im Browser des großen Bildschirms: ein Raum, die Regeln aus server/ und je Handy eine Leitung über den Spiele-Server. */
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
  let gilt = !!alt && !!host && alt.raum.spiel.code === host.code && alt.raum.spiel.hostToken === host.token && Date.now() - alt.raum.zuletzt < GUELTIG;
  const schluessel = gilt ? alt!.schluessel : crypto.randomUUID();
  const draht = gilt ? await meldeAn(host!.code, schluessel) : null;
  // Den alten Code hat inzwischen jemand anderes: Dann gibt es einen neuen Raum
  gilt = !!draht;
  const { code, ws: erster } = draht ?? (await neuerCode(schluessel));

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
  if (gilt) lade([alt!.raum]);
  vergeben = raeume.has(code);

  /* ---------- Der Bildschirm selbst ---------- */

  // Kopien, sonst ändert sich der angezeigte Stand unter der Oberfläche weg
  const ich = seite((name, ...a) => { const kopie = structuredClone(a); queueMicrotask(() => bildschirm.melde(name, ...kopie)); });
  verbinde(ich.s);

  /* ---------- Handys ---------- */

  let ws = erster, offen = true;
  type Handy = { gehoert: number; rufe: ReturnType<typeof seite>['rufe']; weg: () => void; direkt: Direkt | null; erledigt: Set<number>; schicke: (p: Post) => void };
  const handys = new Map<string, Handy>();
  // Steigt immer, auch über ein Neuladen hinweg: Daran erkennt das Handy den neuesten Stand
  let zaehler = 0;
  const nummer = () => (zaehler = Math.max(Date.now(), zaehler + 1));
  function handy(nr: string) {
    const schicke = (p: Post) => {
      const roh = JSON.stringify(p);
      h.direkt?.schicke(roh);
      if (offen) ws.send(`${nr}|${roh}`);
    };
    const { s, rufe } = seite((name, d) => schicke({ n: name, d, z: nummer() }));
    const h: Handy = { gehoert: Date.now(), rufe, schicke, direkt: null, erledigt: new Set(), weg: () => { h.direkt?.schliesse(); if (handys.delete(nr)) rufe('disconnect'); } };
    handys.set(nr, h);
    verbinde(s);
    return h;
  }
  const alleWeg = () => { for (const h of [...handys.values()]) h.weg(); };

  let gehoert = Date.now(), gemeldet = 0;
  function empfange(roh: string) {
    const jetzt = (gehoert = Date.now());
    // Zeigt dem Server, dass hier noch jemand ist, auch wenn der Browser im Hintergrund die Uhren bremst
    if (jetzt - gemeldet > 2000) { gemeldet = jetzt; ws.send('k'); }
    const i = roh.indexOf('|');
    if (i < 1) return;
    const nr = roh.slice(0, i), post = roh.slice(i + 1);
    const h = handys.get(nr);
    if (h) h.gehoert = jetzt;
    if (!post) return h?.weg();
    // Es galt schon als weg oder kommt von vor dem Neuladen: soll sich neu anmelden
    if (post === 'q') { if (!h) ws.send(`${nr}|{"neu":1}`); return; }
    lies(nr, post);
  }
  /** Eine Nachricht vom Handy, über den Server oder direkt */
  function lies(nr: string, post: string) {
    let h = handys.get(nr);
    if (post.length > MAX_POST) return;
    let p: Post;
    try { p = JSON.parse(post) as Post; } catch { return; }
    if (p?.w) {
      if (!h || !KANN_DIREKT || typeof p.w.sdp !== 'string') return;
      const dieses = h;
      h.direkt?.schliesse();
      try {
        h.direkt = Direkt.nimmAn(p.w, (w) => dieses.schicke({ w }), (roh) => { if (handys.get(nr) === dieses) lies(nr, roh); });
      } catch { h.direkt = null; }
      return;
    }
    // Den Raum steuert nur dieser Bildschirm, und „weg“ meldet die Leitung, nicht das Handy
    if (typeof p?.n !== 'string' || !/^(raum|spieler|zug):/.test(p.n)) return;
    h ??= handy(nr);
    // Schon auf dem anderen Weg angekommen
    if (typeof p.i !== 'number' || h.erledigt.has(p.i)) return;
    h.erledigt.add(p.i);
    const { schicke } = h, { i } = p;
    h.rufe(p.n, p.d, (a: unknown) => schicke({ i, a }));
  }

  let zuEnde = false;
  function horche() {
    const dieser = ws;
    offen = true;
    gehoert = Date.now();
    dieser.onmessage = (e) => empfange(String(e.data));
    dieser.onclose = () => { if (dieser === ws) void neuVerbinden(); };
  }
  async function neuVerbinden() {
    if (!offen || zuEnde) return;
    offen = false;
    ws.onmessage = ws.onclose = null;
    ws.close();
    alleWeg();
    const neu = await meldeAn(code, schluessel, () => zuEnde);
    if (!neu) return;
    if (zuEnde) return neu.ws.close();
    ws = neu.ws;
    horche();
  }
  horche();

  let zuletzt = Date.now();
  const puls = setInterval(() => {
    const jetzt = Date.now();
    // War der Rechner zugeklappt, sind nicht alle Handys weg, sondern er hat geschlafen
    if (jetzt - zuletzt > 5000) { gehoert = jetzt; for (const h of handys.values()) h.gehoert = jetzt; }
    zuletzt = jetzt;
    for (const h of [...handys.values()]) if (jetzt - h.gehoert > STILL) h.weg();
    if (!offen) return;
    if (jetzt - gehoert > STILL) return void neuVerbinden();
    if (jetzt - gehoert > 2500) ws.send('p');
  }, 2000);

  /* ---------- Ende ---------- */

  function schliesse() {
    zuEnde = true;
    sichere();
    clearInterval(puls);
    removeEventListener('pagehide', sichere);
    funk.close();
    for (const r of raeume.values()) r.spiel.schliesse();
    alleWeg();
    if (sicherUhr) clearTimeout(sicherUhr);
    offen = false;
    ws.onclose = null;
    ws.close();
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

/** Meldet den Raum beim Server an und bleibt dran, bis es klappt. null: Der Code gehört jemand anderem. */
async function meldeAn(code: string, schluessel: string, schluss = () => false): Promise<{ code: string; ws: WebSocket } | null> {
  for (let n = 0; !schluss(); n++) {
    const ws = new WebSocket(`${RELAIS}${code}?bildschirm`);
    const antwort = await new Promise<string>((fertig) => {
      ws.onopen = () => ws.send(JSON.stringify({ h: schluessel }));
      ws.onmessage = (e) => fertig(String(e.data));
      ws.onclose = () => fertig('');
      setTimeout(() => fertig(''), 8000);
    });
    if (antwort === 'ok') return { code, ws };
    ws.onmessage = ws.onclose = ws.onopen = null;
    ws.close();
    if (antwort === 'belegt') return null;
    await new Promise((weiter) => setTimeout(weiter, Math.min(500 * 2 ** n, 5000)));
  }
  return null;
}
async function neuerCode(schluessel: string) {
  for (;;) {
    const d = await meldeAn(wuerfleCode(), schluessel);
    if (d) return d;
  }
}
