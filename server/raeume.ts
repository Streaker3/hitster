import type { Antwort, Song } from '../shared/typen';
import { Regelfehler, Spiel } from './spiel';

/** Räume und Aktionen, ohne zu wissen, worüber die Geräte verbunden sind.
 *  Zu Hause steckt Socket.IO dahinter (server/index.ts), auf der Webseite der Spiele-Server (src/web). */
export interface Leitung {
  on(name: string, tue: (...a: unknown[]) => void): unknown;
  emit(name: string, ...a: unknown[]): unknown;
}
export interface Raum {
  spiel: Spiel;
  host: Leitung | null;
  handys: Map<string, Leitung>;
  zuletzt: number;
}
export type Gesichert = { zuletzt: number; spiel: ReturnType<Spiel['sichern']> };

export const ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const wuerfleCode = () => Array.from({ length: 4 }, () => ZEICHEN[Math.floor(Math.random() * ZEICHEN.length)]).join('');
/** So lange lässt sich ein gesicherter Raum wieder öffnen */
export const GUELTIG = 12 * 3600_000;

type Daten = Record<string, unknown>;
const text = (x: unknown) => (typeof x === 'string' ? x.slice(0, 100) : '');
const zahl = (x: unknown) => (typeof x === 'number' ? x : NaN);

export function starteRaeume(songs: Song[], { geaendert, naechsterCode = wuerfleCode }: { /** Nach jeder Änderung: sichern, Musik vorladen */ geaendert: (raum: Raum) => void; naechsterCode?: () => string }) {
  const raeume = new Map<string, Raum>();

  function neuerRaum(): Raum {
    // Vor dem Abweisen erst die Räume räumen, in denen nie jemand war
    if (raeume.size >= 200) for (const [c, r] of raeume) if (!r.host && !r.spiel.spieler.length) raeume.delete(c);
    if (raeume.size >= 200) throw new Regelfehler('Gerade sind zu viele Räume offen. Versuch es später noch mal.');
    let code: string;
    do code = naechsterCode();
    while (raeume.has(code));
    const raum = { host: null, handys: new Map(), zuletzt: Date.now() } as unknown as Raum;
    raum.spiel = new Spiel(code, songs, () => sende(raum));
    raeume.set(code, raum);
    return raum;
  }

  const sichern = (): Gesichert[] => [...raeume.values()].filter((r) => r.spiel.spieler.length).map((r) => ({ zuletzt: r.zuletzt, spiel: r.spiel.sichern() }));

  function lade(daten: Gesichert[]) {
    for (const d of daten) {
      // Jeder Raum für sich: Ein kaputter darf die anderen nicht mitreißen
      try {
        if (Date.now() - d.zuletzt > GUELTIG) continue;
        const raum = { host: null, handys: new Map(), zuletzt: d.zuletzt } as unknown as Raum;
        raum.spiel = Spiel.lade(d.spiel, songs, () => sende(raum));
        raeume.set(d.spiel.code, raum);
      } catch (e) {
        console.error('Ein alter Raum ließ sich nicht laden:', e);
      }
    }
  }

  function sende(raum: Raum) {
    // Beim Laden meldet sich das Spiel schon, bevor es im Raum steht
    if (!raum.spiel) return;
    raum.zuletzt = Date.now();
    raum.host?.emit('stand', raum.spiel.sicht({ host: true }));
    for (const [id, s] of raum.handys) s.emit('stand', raum.spiel.sicht({ spieler: id }));
    geaendert(raum);
  }

  function raeumeAuf() {
    for (const [code, r] of raeume)
      if (!r.host && !r.handys.size && Date.now() - r.zuletzt > 3 * 3600_000) {
        r.spiel.schliesse();
        raeume.delete(code);
      }
  }

  /** Ein neues Gerät ist da, Bildschirm oder Handy */
  function verbinde(socket: Leitung) {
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
      einspruchSek: d.einspruchSek,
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
    auf('host:stumm', (d) => alsHost().spiel.setzeStumm(!!d.an));
    auf('host:siegerlied', (d) => alsHost().spiel.naechstesSiegerlied(text(d.audio)));
    auf('host:lied', (d) => alsHost().spiel.spieleLied(text(d.id), !!d.alle));
    auf('host:ruhe', (d) => alsHost().spiel.setzeLiedAus(!!d.an));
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
    // Drücken zwei gleichzeitig, läuft es beim zweiten eben schon
    auf('spieler:start', () => { const { spiel } = alsSpieler(); if (spiel.phase === 'LOBBY') spiel.starte(); });
    auf('spieler:name', (d) => { const { spiel, id } = alsSpieler(); spiel.benenne(id, text(d.name)); });
    auf('spieler:lied', (d) => alsSpieler().spiel.spieleLied(text(d.id), !!d.alle));
    auf('spieler:ruhe', (d) => alsSpieler().spiel.setzeLiedAus(!!d.an));
    auf('spieler:pause', (d) => alsSpieler().spiel.pausiere(!!d.an));
    auf('spieler:stumm', (d) => alsSpieler().spiel.setzeStumm(!!d.an));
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
  }

  return { raeume, verbinde, sichern, lade, raeumeAuf };
}
