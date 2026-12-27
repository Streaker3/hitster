import type { DataConnection, Peer } from 'peerjs';
import { istHost, raum } from '../weg';
import { merke } from '../netz';

/** Ersetzt auf der Webseite `socket.io-client`. Der große Bildschirm ist selbst der Server (zentrale.ts),
 *  die Handys verbinden sich direkt mit ihm. PeerJS vermittelt nur den ersten Kontakt. */
export const peerId = (code: string) => `hipster-spiel-${code}`;
/** Darüber finden die Geräte ihre Adressen heraus. Umleiten kann keiner davon: Im selben WLAN klappt es, zwischen fremden Netzen meistens. */
export const NETZ = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
type Tue = (...a: never[]) => void;
/** n: Aktion, d: Daten, i: Nummer der Frage, a: Antwort darauf, p: Lebenszeichen */
export type Post = { n?: string; d?: unknown; i?: number; a?: unknown; p?: 1 };

const PING = 2000;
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
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  /** Zählt die Versuche. Was von einem alten kommt, gilt nicht mehr. */
  private lauf = 0;
  private seit = 0;
  private gehoert = 0;
  private nr = 0;
  private offen = new Map<number, { ok: (x: unknown) => void; nein: (e: Error) => void }>();
  private uhren: ReturnType<typeof setTimeout>[] = [];
  private warDa = false;
  private vergeblich = 0;
  /** Unter diesem Code meldet sich kein Bildschirm */
  private leer = false;

  constructor(private code: string) {
    super();
    const wach = () => { if (document.visibilityState === 'visible') this.aufgewacht(); };
    document.addEventListener('visibilitychange', wach);
    addEventListener('online', wach);
  }

  /** Handys schlafen ein und merken nicht, dass die Leitung inzwischen tot ist: sofort nachfragen */
  private aufgewacht() {
    if (!this.active || this.leer) return;
    if (!this.connected) return this.connect();
    const vorher = Date.now(), lauf = this.lauf;
    this.schicke({ p: 1 });
    this.uhren.push(setTimeout(() => { if (lauf === this.lauf && this.gehoert < vorher) this.verloren(); }, 1500));
  }

  connect() {
    if (this.connected || !this.active || Date.now() - this.seit < 3000) return;
    void this.versuche();
  }

  private async versuche() {
    const lauf = ++this.lauf;
    const gilt = () => lauf === this.lauf && this.active;
    this.seit = Date.now();
    this.raeumeUhren();
    this.conn?.close();
    this.conn = null;
    const nochmal = (ms: number) => { if (gilt()) { this.lauf++; this.raeumeUhren(); this.uhren.push(setTimeout(() => void this.versuche(), ms)); } };
    // Hängt der Aufbau, hilft oft ein ganz neuer Anlauf
    this.uhren.push(setTimeout(() => { if (gilt()) { this.peer?.destroy(); this.peer = null; nochmal(0); } }, 14_000));
    try {
      const { Peer } = await import('peerjs');
      if (!gilt()) return;
      let peer = this.peer;
      if (!peer || peer.destroyed || peer.disconnected) {
        peer?.destroy();
        peer = this.peer = new Peer({ debug: 0, config: NETZ });
      }
      peer.removeAllListeners('error');
      peer.on('error', (e) => {
        if (!gilt() || this.connected) return;
        if (e.type !== 'peer-unavailable') return nochmal(1500);
        // Lädt der Bildschirm nur neu, ist er gleich wieder da. Einen falschen Code sagt man dagegen sofort.
        if (this.warDa || ++this.vergeblich < (merke.lies(`hipster-platz-${this.code}`) ? 3 : 1)) return nochmal(800);
        this.raeumeUhren();
        this.leer = this.connected = true;
        this.melde('connect');
      });
      if (!peer.open) await new Promise<void>((ok) => peer.once('open', () => ok()));
      if (!gilt()) return;
      const conn = (this.conn = peer.connect(peerId(this.code), { reliable: true }));
      // Lädt der Bildschirm gerade neu, geht die Anfrage manchmal an seinen alten Draht und verpufft
      this.uhren.push(setTimeout(() => { if (!conn.open && !conn.peerConnection?.remoteDescription) nochmal(0); }, 3500));
      conn.on('open', () => {
        if (!gilt()) return conn.close();
        this.raeumeUhren();
        this.gehoert = Date.now();
        this.warDa = this.connected = true;
        const puls = () => {
          if (!gilt()) return;
          if (Date.now() - this.gehoert > STILL) return this.verloren();
          this.schicke({ p: 1 });
          this.uhren.push(setTimeout(puls, PING));
        };
        puls();
        this.melde('connect');
      });
      conn.on('data', (roh) => { if (gilt()) this.empfange(JSON.parse(String(roh)) as Post); });
      conn.on('close', () => { if (gilt()) { if (this.connected) this.verloren(); else nochmal(800); } });
      conn.on('error', () => { if (gilt() && !this.connected) nochmal(1500); });
    } catch {
      nochmal(2000);
    }
  }

  private empfange(p: Post) {
    this.gehoert = Date.now();
    if (p.n) this.melde(p.n, p.d);
    else if (p.i !== undefined) {
      this.offen.get(p.i)?.ok(p.a);
      this.offen.delete(p.i);
    }
  }
  private schicke(p: Post) {
    if (this.conn?.open) void this.conn.send(JSON.stringify(p));
  }
  private raeumeUhren() {
    for (const t of this.uhren.splice(0)) clearTimeout(t);
  }
  private verloren() {
    this.connected = false;
    this.lauf++;
    this.raeumeUhren();
    this.conn?.close();
    this.conn = null;
    for (const f of this.offen.values()) f.nein(new Error('Verbindung weg'));
    this.offen.clear();
    this.melde('disconnect');
    if (this.active) this.uhren.push(setTimeout(() => { if (!this.connected && this.active) void this.versuche(); }, 700));
  }

  protected frage(name: string, daten: object): Promise<unknown> {
    if (this.leer) return Promise.resolve({ ok: false, fehler: 'Diesen Raum gibt es nicht. Prüf den Code auf dem Bildschirm.' });
    return new Promise((ok, nein) => {
      const i = ++this.nr;
      this.offen.set(i, { ok, nein });
      this.schicke({ n: name, d: daten, i });
    });
  }
  disconnect() {
    this.active = this.connected = false;
    this.lauf++;
    this.raeumeUhren();
    this.peer?.destroy();
    this.peer = this.conn = null;
  }
}

export function io(): Leitung {
  const l = istHost ? new HostLeitung() : new HandyLeitung(raum ?? '');
  // Erst wenn alle Zuhörer angemeldet sind
  setTimeout(() => l.connect());
  return l;
}
