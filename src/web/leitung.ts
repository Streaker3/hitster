import { istHost, raum } from '../weg';
import { Direkt, KANN_DIREKT, type Aufbau } from './direkt';

/** Ersetzt auf der Webseite `socket.io-client`. Der große Bildschirm führt das Spiel (zentrale.ts),
 *  der Spiele-Server (Projekt Spiele-Server, src/relais.js) reicht die Nachrichten zwischen ihm und den Handys weiter.
 *  Klappt es, laufen sie zusätzlich auf direktem Weg (direkt.ts). */
const LOKAL = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)$/.test(location.hostname);
export const RELAIS = `${LOKAL ? `ws://${location.hostname}:8787` : 'wss://spiele.spiele-server.workers.dev'}/raum/hipster/`;
type Tue = (...a: never[]) => void;
/** n: Aktion, d: Daten, i: Nummer der Frage, a: Antwort darauf, neu: Der Bildschirm kennt dieses Handy nicht mehr, bitte neu anmelden,
 *  z: laufende Nummer einer Meldung vom Bildschirm, w: Aufbau der direkten Verbindung */
export type Post = { n?: string; d?: unknown; i?: number; a?: unknown; neu?: 1; z?: number; w?: Aufbau };

const PING = 2500;
/** So lange darf es still sein, bevor die Leitung als tot gilt */
export const STILL = 8000;

export abstract class Leitung {
  connected = false;
  active = true;
  private hoerer = new Map<string, Tue[]>();
  on(name: string, tue: Tue) {
    this.hoerer.set(name, [...(this.hoerer.get(name) ?? []), tue]);
    return this;
  }
  melde(name: string, ...a: unknown[]) {
    for (const f of this.hoerer.get(name) ?? []) (f as (...a: unknown[]) => void)(...a);
  }
  timeout(ms: number) {
    return {
      emitWithAck: (name: string, daten: object = {}) =>
        new Promise<unknown>((ok, nein) => {
          const t = setTimeout(() => nein(new Error('Keine Antwort')), ms);
          this.frage(name, daten).then(ok, nein).finally(() => clearTimeout(t));
        }),
    };
  }
  protected abstract frage(name: string, daten: object): Promise<unknown>;
  abstract connect(): void;
  abstract disconnect(): void;
}

class HostLeitung extends Leitung {
  private startet = false;
  private zentrale: Awaited<ReturnType<typeof import('./zentrale')['starteZentrale']>> | null = null;

  connect() {
    if (this.connected || this.startet || !this.active) return;
    this.startet = true;
    void import('./zentrale')
      .then((m) => m.starteZentrale(this))
      .then((z) => {
        if (!this.active) return z.schliesse();
        this.zentrale = z;
        this.connected = true;
        this.melde('connect');
      })
      .catch((e) => {
        console.error(e);
        setTimeout(() => this.connect(), 2000);
      })
      .finally(() => { this.startet = false; });
  }
  disconnect() {
    this.active = this.connected = false;
    this.zentrale?.schliesse();
    this.zentrale = null;
  }
  protected frage(name: string, daten: object) {
    return this.zentrale ? this.zentrale.frage(name, daten) : Promise.reject(new Error('Nicht verbunden'));
  }
}

class HandyLeitung extends Leitung {
  private ws: WebSocket | null = null;
  private gehoert = 0;
  private nr = 0;
  private offen = new Map<number, { ok: (x: unknown) => void; nein: (e: Error) => void }>();
  private puls: ReturnType<typeof setInterval> | undefined;
  private uhr: ReturnType<typeof setTimeout> | undefined;
  private vergeblich = 0;
  /** Diesen Raum gibt es nicht */
  private leer = false;
  private direkt: Direkt | null = null;
  private versuch = 0;
  private misserfolge = 0;
  private naechster = 0;
  /** Der Bildschirm hat schon geantwortet, kennt dieses Handy also */
  private angemeldet = false;
  /** Nummer des neuesten Stands */
  private zuletzt = 0;

  constructor(private code: string) {
    super();
    const wach = () => { if (document.visibilityState === 'visible') this.aufgewacht(); };
    document.addEventListener('visibilitychange', wach);
    addEventListener('online', wach);
  }

  /** Handys schlafen ein und merken nicht, dass die Leitung inzwischen tot ist: sofort nachfragen */
  private aufgewacht() {
    if (!this.active || this.leer) return;
    const ws = this.ws;
    if (ws?.readyState !== WebSocket.OPEN) return this.oeffne();
    const vorher = Date.now();
    this.gehoert = vorher;
    this.misserfolge = this.naechster = 0;
    ws.send('q');
    setTimeout(() => { if (ws === this.ws && this.gehoert <= vorher) this.abgerissen(ws); }, 2500);
  }

  connect() {
    // Steht oder entsteht die Leitung schon, fehlt nur noch der Bildschirm
    if (!this.ws && this.active && !this.leer) this.oeffne();
  }

  private oeffne() {
    clearTimeout(this.uhr);
    if (this.ws) this.vergiss(this.ws);
    const ws = (this.ws = new WebSocket(RELAIS + this.code));
    this.gehoert = Date.now();
    clearInterval(this.puls);
    this.puls = setInterval(() => {
      if (Date.now() - this.gehoert > STILL) this.abgerissen(ws);
      else if (ws.readyState === WebSocket.OPEN) ws.send('q');
    }, PING);
    ws.onmessage = (e) => { if (ws === this.ws) this.empfange(String(e.data)); };
    ws.onclose = () => this.abgerissen(ws);
  }
  private vergiss(ws: WebSocket) {
    ws.onmessage = ws.onclose = null;
    ws.close();
    this.ws = null;
    clearInterval(this.puls);
    this.direkt?.schliesse();
    this.direkt = null;
  }

  /** Baut die Abkürzung auf, sobald der Bildschirm dieses Handy kennt. Klappt es nicht, erst nach und nach wieder. */
  private kuerzeAb() {
    if (!KANN_DIREKT || this.direkt || this.misserfolge >= 5 || Date.now() < this.naechster) return;
    const ws = this.ws, v = ++this.versuch;
    const scheitert = () => {
      if (this.direkt?.v !== v) return;
      this.direkt.schliesse();
      this.direkt = null;
      this.naechster = Date.now() + 5000 * 2 ** this.misserfolge++;
    };
    try {
      this.direkt = Direkt.rufeAn(v, (w) => { if (ws === this.ws && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ w } satisfies Post)); }, (roh) => { if (this.direkt?.v === v) this.lies(roh); }, scheitert);
    } catch {
      this.misserfolge = 5;
    }
    setTimeout(() => { if (this.direkt?.v === v && !this.direkt.offen) scheitert(); }, 12_000);
  }
  private abgerissen(ws: WebSocket) {
    if (ws !== this.ws) return;
    this.vergiss(ws);
    this.setze(false);
    if (this.active) this.uhr = setTimeout(() => this.oeffne(), Math.min(500 * 2 ** this.vergeblich++, 5000));
  }

  /** Verbunden heißt: Auch der Bildschirm ist da */
  private setze(da: boolean) {
    this.angemeldet = false;
    this.direkt?.schliesse();
    this.direkt = null;
    if (this.connected) {
      this.connected = false;
      for (const f of this.offen.values()) f.nein(new Error('Verbindung weg'));
      this.offen.clear();
      this.melde('disconnect');
    }
    if (!da) return;
    this.connected = true;
    this.melde('connect');
  }

  private empfange(roh: string) {
    this.gehoert = Date.now();
    this.vergeblich = 0;
    if (roh === 'o') { if (this.angemeldet) this.kuerzeAb(); return; }
    if (roh === 'B1' || roh === 'B0') return this.setze(roh === 'B1');
    if (roh === 'B-') {
      if (this.ws) this.vergiss(this.ws);
      this.leer = true;
      return this.setze(true);
    }
    this.lies(roh);
  }
  /** Kommt über beide Wege, also doppelt: Alte Stände und schon beantwortete Fragen fallen weg */
  private lies(roh: string) {
    const p = JSON.parse(roh) as Post;
    if (p.neu) this.setze(true);
    else if (p.w) this.direkt?.nimm(p.w);
    else if (p.n) {
      if (p.n === 'stand' && p.z) {
        if (p.z <= this.zuletzt) return;
        this.zuletzt = p.z;
      }
      this.melde(p.n, p.d);
    } else if (p.i !== undefined) {
      this.angemeldet = true;
      this.offen.get(p.i)?.ok(p.a);
      this.offen.delete(p.i);
    }
  }

  protected frage(name: string, daten: object): Promise<unknown> {
    if (this.leer) return Promise.resolve({ ok: false, fehler: 'Diesen Raum gibt es nicht. Prüf den Code auf dem Bildschirm.' });
    return new Promise((ok, nein) => {
      const i = ++this.nr;
      this.offen.set(i, { ok, nein });
      const roh = JSON.stringify({ n: name, d: daten, i } satisfies Post);
      this.direkt?.schicke(roh);
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(roh);
    });
  }
  disconnect() {
    this.active = this.connected = false;
    clearTimeout(this.uhr);
    if (this.ws) this.vergiss(this.ws);
  }
}

export function io(): Leitung {
  const l = istHost ? new HostLeitung() : new HandyLeitung(raum ?? '');
  // Erst wenn alle Zuhörer angemeldet sind
  setTimeout(() => l.connect());
  return l;
}
