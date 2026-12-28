import { FARBEN, JAHRE, REGELN, RICHTUNGEN, SPRACHEN, type Aufloesung, type Auswahl, type Karte, type PauseGrund, type Phase, type Richtung, type Song, type Sprache, type Stand } from '../shared/typen';
import { normalisiere, passt, passtInterpret, varianten } from '../shared/text';

/** Läuft auf dem Server und im Browser */
const zufallsHex = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

export class Regelfehler extends Error {}
const nein = (text: string): never => {
  throw new Regelfehler(text);
};

interface Spieler {
  id: string;
  /** Mehrere, damit ein über den Namen zurückgeholter Platz das alte Handy nicht aussperrt */
  tokens: string[];
  name: string;
  farbe: string;
  chips: number;
  karten: Karte[];
  /** Songs, die jemand selbst richtig gelegt oder geschnappt hat, in dieser Reihenfolge. Ohne die Startkarte. */
  geholt: string[];
  verbunden: boolean;
}

export const karteVon = (s: Song): Karte => ({ id: s.id, titel: s.titel, interpret: s.interpret, jahr: s.jahr, cover: s.cover });

/** Lücke i liegt vor Karte i, Lücke n hinter der letzten. Gleiches Jahr zählt auf beiden Seiten. */
export function lueckePasst(karten: Karte[], luecke: number, jahr: number): boolean {
  const links = karten[luecke - 1]?.jahr ?? -Infinity;
  const rechts = karten[luecke]?.jahr ?? Infinity;
  return links <= jahr && jahr <= rechts;
}

export const jahrzehnt = (jahr: number) => Math.max(1960, Math.floor(jahr / 10) * 10);

export function waehleSongs(songs: Song[], a: Auswahl): Song[] {
  return songs.filter((s) =>
    (!a.jahre.length || a.jahre.includes(jahrzehnt(s.jahr))) &&
    (!a.richtungen.length || a.richtungen.includes(s.richtung)) &&
    (a.sprache === 'alle' || s.deutsch === (a.sprache === 'deutsch')));
}

const ALLES: Auswahl = { jahre: [], richtungen: [], sprache: 'alle' };

/** Prüft, was vom Host kommt. Sind alle angekreuzt, ist das dasselbe wie keine Einschränkung. */
function pruefeAuswahl(roh: unknown): Auswahl {
  const a = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  const liste = <T extends string | number>(x: unknown, erlaubt: T[]): T[] => {
    if (!Array.isArray(x) || x.some((y) => !erlaubt.includes(y as T))) return nein('Diese Songauswahl gibt es nicht.');
    const gewaehlt = erlaubt.filter((y) => x.includes(y));
    return gewaehlt.length === erlaubt.length ? [] : gewaehlt;
  };
  if (typeof a.sprache !== 'string' || !Object.hasOwn(SPRACHEN, a.sprache)) return nein('Diese Songauswahl gibt es nicht.');
  return { jahre: liste(a.jahre, Object.keys(JAHRE).map(Number)), richtungen: liste(a.richtungen, Object.keys(RICHTUNGEN) as Richtung[]), sprache: a.sprache as Sprache };
}

export function mische<T>(liste: T[], zufall: () => number): T[] {
  const l = [...liste];
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1));
    [l[i], l[j]] = [l[j]!, l[i]!];
  }
  return l;
}

export class Spiel {
  phase: Phase = 'LOBBY';
  nr = 0;
  spieler: Spieler[] = [];
  auswahl: Auswahl = ALLES;
  chipLeicht = false;
  einspruchSek: number = REGELN.einspruchMs / 1000;
  ziel = 10;
  song: Song | null = null;
  audio: string | null = null;
  stapel: Song[] = [];
  pause: PauseGrund | null = null;
  /** Jemand hat am Handy den Ton ausgemacht */
  stumm = false;
  hostToken: string = crypto.randomUUID();

  private aktiv: string | null = null;
  private luecke: number | null = null;
  private text = { titel: '', interpret: '' };
  private einsprueche: { spieler: string; luecke: number }[] = [];
  private gepasst = new Set<string>();
  private uebersprungen: Karte | null = null;
  private aufloesung: Aufloesung | null = null;
  private sieger: string[] = [];
  private gespielt = new Set<string>();
  /** Alle Songs dieser Runde, die wirklich zu hören waren */
  private verlauf: Song[] = [];
  /** Was am Ende nacheinander läuft: erst die Songs, die der Sieger geholt hat, auf Wunsch der ganze Verlauf */
  private reihe: Song[] = [];
  /** Am Ende die Musik angehalten */
  private liedAus = false;
  private tonFehler = 0;
  /** Fehlversuche je Song. Nach dem zweiten kommt er in dieser Runde nicht mehr. */
  private readonly kaputt = new Map<string, number>();
  /** Der Host hat gemeldet, dass die Musik läuft */
  private hoert = false;
  private anzahl: number;
  private readonly alleTitel: Set<string>;
  private readonly alleInterpreten: Set<string>;
  private uhr: { ende: number; rest: number; dauer: number; dann: () => void; t: ReturnType<typeof setTimeout> | null } | null = null;

  constructor(
    readonly code: string,
    private readonly songs: Song[],
    private readonly geaendert: () => void = () => {},
    private readonly zufall: () => number = Math.random,
  ) {
    this.anzahl = songs.length;
    this.alleTitel = new Set(songs.flatMap((s) => varianten(s.titel, s.titelAuch).map(normalisiere)));
    this.alleInterpreten = new Set(songs.flatMap((s) => varianten(s.interpret, s.interpretAuch).map(normalisiere)));
  }

  /* ---------- Uhr ---------- */

  private stoppe() {
    if (this.uhr?.t) clearTimeout(this.uhr.t);
    this.uhr = null;
  }

  private stelle(dauer: number, dann: () => void) {
    this.stoppe();
    this.uhr = { ende: 0, rest: dauer, dauer, dann, t: null };
    if (!this.pause) this.laufe();
  }

  private laufe() {
    const u = this.uhr;
    if (!u || u.t) return;
    u.ende = Date.now() + u.rest;
    u.t = setTimeout(() => {
      this.uhr = null;
      u.dann();
      this.geaendert();
    }, u.rest);
  }

  private halte() {
    const u = this.uhr;
    if (!u?.t) return;
    clearTimeout(u.t);
    u.t = null;
    u.rest = Math.max(0, u.ende - Date.now());
  }

  get laeuft() {
    return this.phase !== 'LOBBY' && this.phase !== 'ENDE';
  }

  setzePause(grund: PauseGrund | null) {
    if (!this.laeuft || grund === this.pause) return;
    this.pause = grund;
    // Nach einer Tonpause bekommt der Host wieder die volle Wartezeit
    if (!grund && this.phase === 'HOEREN' && !this.hoert) this.stelle(REGELN.tonWarteMs, () => this.setzePause('ton'));
    if (grund) this.halte();
    else this.laufe();
    this.geaendert();
  }

  /** Pause vom Handy. Weiter geht es dort nur, wenn auch jemand von Hand angehalten hat. */
  pausiere(an: boolean) {
    if (!this.laeuft) nein('Gerade läuft kein Spiel.');
    if (an ? !this.pause : this.pause === 'hand') this.setzePause(an ? 'hand' : null);
    else if (!an && this.pause) nein('Das geht gerade nur am großen Bildschirm.');
  }

  setzeStumm(an: boolean) {
    if (an === this.stumm) return;
    this.stumm = an;
    this.geaendert();
  }

  schliesse() {
    this.stoppe();
  }

  /* ---------- Lobby ---------- */

  private finde(id: string): Spieler {
    return this.spieler.find((s) => s.id === id) ?? nein('Du bist nicht mehr in diesem Raum.');
  }

  private static name(roh: string): string {
    const sichtbar = roh.replace(/[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu, '').replace(/\s+/g, ' ').trim();
    // Nach Zeichen kürzen, nicht nach Bytes, sonst bleibt von einem Emoji ein halbes übrig
    return [...sichtbar].slice(0, REGELN.maxName).join('').trim();
  }

  tritBei(nameRoh: string, farbe?: string, kennung: string = crypto.randomUUID()): Spieler {
    const name = Spiel.name(nameRoh);
    if (!name) nein('Gib einen Namen ein.');
    const alt = this.spieler.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (this.phase !== 'LOBBY') {
      if (alt?.verbunden) return nein(`${alt.name} spielt schon mit. Bist du das auf einem neuen Handy? Schließ das Spiel auf dem alten und warte 10 Sekunden.`);
      // Handy leer, neuer Browser: Wer den Namen nennt, bekommt den getrennten Platz zurück
      if (alt) {
        alt.tokens.push(kennung);
        alt.verbunden = true;
        this.geaendert();
        return alt;
      }
      if (this.phase === 'ENDE') nein('Diese Runde ist gerade vorbei. Komm gleich in der nächsten dazu.');
    } else if (alt) nein('Den Namen gibt es schon. Nimm einen anderen oder lass den alten Platz am Bildschirm entfernen.');
    if (this.spieler.length >= REGELN.maxSpieler) nein(`Der Raum ist voll (${REGELN.maxSpieler} Plätze).`);
    const frei = FARBEN.filter((f) => !this.spieler.some((s) => s.farbe === f));
    const s: Spieler = {
      id: zufallsHex(4),
      tokens: [kennung],
      name,
      farbe: frei.find((f) => f === farbe) ?? frei[0]!,
      chips: 0,
      karten: [],
      geholt: [],
      verbunden: true,
    };
    // Nachzügler steigen mit Startkarte und Chips am Ende der Reihe ein
    if (this.laeuft) {
      const start = this.stapel.pop() ?? nein('Es sind keine Karten mehr da.');
      this.gespielt.add(start.id);
      s.karten = [karteVon(start)];
      s.chips = REGELN.startChips;
    }
    this.spieler.push(s);
    this.geaendert();
    return s;
  }

  setzeVerbunden(id: string, verbunden: boolean) {
    const s = this.spieler.find((x) => x.id === id);
    if (!s || s.verbunden === verbunden) return;
    s.verbunden = verbunden;
    this.geaendert();
  }

  benenne(id: string, roh: string) {
    if (this.phase !== 'LOBBY') nein('Der Name geht nur vor dem Spiel zu ändern.');
    const s = this.finde(id), name = Spiel.name(roh);
    if (!name) nein('Gib einen Namen ein.');
    if (this.spieler.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) nein('Den Namen gibt es schon. Nimm einen anderen.');
    s.name = name;
    this.geaendert();
  }

  setzeFarbe(id: string, farbe: string) {
    if (this.phase !== 'LOBBY') nein('Die Farbe geht nur vor dem Spiel zu ändern.');
    const s = this.finde(id);
    if (!(FARBEN as readonly string[]).includes(farbe)) nein('Diese Farbe gibt es nicht.');
    if (this.spieler.some((x) => x.id !== id && x.farbe === farbe)) nein('Die Farbe ist schon vergeben.');
    s.farbe = farbe;
    this.geaendert();
  }

  setzeEinstellungen(e: { auswahl?: unknown; ziel?: number; chipLeicht?: unknown; einspruchSek?: unknown }) {
    if (this.phase !== 'LOBBY') nein('Einstellungen gehen nur vor dem Spiel.');
    const auswahl = e.auswahl === undefined ? this.auswahl : pruefeAuswahl(e.auswahl);
    if (e.chipLeicht !== undefined && typeof e.chipLeicht !== 'boolean') nein('Diese Einstellung gibt es nicht.');
    if (e.einspruchSek !== undefined && !(REGELN.einspruchZeiten as readonly unknown[]).includes(e.einspruchSek)) nein('Diese Einspruchszeit gibt es nicht.');
    if (e.ziel !== undefined && (!Number.isInteger(e.ziel) || e.ziel < REGELN.zielMin || e.ziel > REGELN.zielMax)) nein('Ungültige Kartenzahl.');
    this.auswahl = auswahl;
    this.anzahl = waehleSongs(this.songs, auswahl).length;
    if (e.chipLeicht !== undefined) this.chipLeicht = e.chipLeicht as boolean;
    if (e.einspruchSek !== undefined) this.einspruchSek = e.einspruchSek as number;
    if (e.ziel !== undefined) this.ziel = e.ziel;
    this.geaendert();
  }

  entferne(id: string) {
    const i = this.spieler.findIndex((s) => s.id === id);
    if (i < 0) return;
    const warAktiv = this.aktiv === id;
    const naechster = this.spieler[(i + 1) % this.spieler.length]!;
    this.spieler.splice(i, 1);
    this.einsprueche = this.einsprueche.filter((e) => e.spieler !== id);
    this.gepasst.delete(id);
    this.sieger = this.sieger.filter((x) => x !== id);
    if (this.phase === 'ENDE') this.kuere();
    if (this.laeuft) {
      if (this.spieler.length < REGELN.minSpieler) this.beende();
      else if (warAktiv) {
        if (this.phase === 'AUFLOESUNG' && this.sieger.length) this.beende();
        else {
          // Der Zug fällt aus, also gibt es die gesetzten Chips zurück
          if (this.phase === 'EINSPRUCH') for (const e of this.einsprueche) this.finde(e.spieler).chips++;
          this.beginneZug(naechster.id);
        }
      } else if (this.phase === 'EINSPRUCH') this.pruefeEinspruchFertig();
    }
    this.geaendert();
  }

  /* ---------- Spiel ---------- */

  starte() {
    if (this.phase !== 'LOBBY') nein('Das Spiel läuft schon.');
    if (this.spieler.length < REGELN.minSpieler) nein(`Ihr braucht mindestens ${REGELN.minSpieler} Spieler.`);
    const alle = waehleSongs(this.songs, this.auswahl);
    if (alle.length < this.spieler.length * 2) nein('Zu dieser Auswahl gibt es zu wenige Songs.');
    // Schon gehörte Songs kommen erst wieder dran, wenn die neuen aufgebraucht sind (Stapel wird von hinten gezogen)
    const frisch = alle.filter((s) => !this.gespielt.has(s.id));
    const alt = alle.filter((s) => this.gespielt.has(s.id));
    this.stapel = [...mische(alt, this.zufall), ...mische(frisch, this.zufall)];
    this.nr++;
    this.sieger = [];
    this.pause = null;
    this.kaputt.clear();
    this.verlauf = [];
    for (const s of this.spieler) {
      const start = this.stapel.pop()!;
      this.gespielt.add(start.id);
      s.karten = [karteVon(start)];
      s.geholt = [];
      s.chips = REGELN.startChips;
    }
    this.beginneZug(this.spieler[Math.floor(this.zufall() * this.spieler.length)]!.id);
    this.geaendert();
  }

  private beginneZug(spielerId: string) {
    this.aktiv = spielerId;
    this.uebersprungen = null;
    this.tonFehler = 0;
    this.ziehe();
  }

  private ziehe() {
    this.stoppe();
    this.hoert = false;
    this.luecke = null;
    this.text = { titel: '', interpret: '' };
    this.einsprueche = [];
    this.gepasst.clear();
    this.aufloesung = null;
    const song = this.stapel.pop();
    if (!song) return this.beende();
    this.song = song;
    this.gespielt.add(song.id);
    this.audio = zufallsHex(12);
    this.nr++;
    this.phase = 'HOEREN';
    // Meldet sich der Host nicht, darf das Spiel nicht stumm hängen bleiben
    this.stelle(REGELN.tonWarteMs, () => this.setzePause('ton'));
  }

  /** Der Host meldet, dass die Musik wirklich zu hören ist. Erst dann läuft die Zeit. */
  tonLaeuft(audio: string) {
    if (audio !== this.audio || this.phase !== 'HOEREN' || this.hoert) return;
    this.hoert = true;
    if (!this.verlauf.includes(this.song!)) this.verlauf.push(this.song!);
    this.tonFehler = 0;
    this.stelle(REGELN.hoerenMs, () => {
      this.phase = 'PLATZIEREN';
      this.stelle(REGELN.platzierenMs, () => this.schliesseAb());
    });
    this.geaendert();
  }

  /** Song nicht abspielbar: kostenlos den nächsten nehmen, nach drei Fehlern in Folge anhalten. */
  tonKaputt(audio: string) {
    if (audio !== this.audio || this.phase !== 'HOEREN' || this.pause) return;
    // Ohne Netz soll kein Song verbraucht werden: Er wandert nur nach unten im Stapel
    this.gespielt.delete(this.song!.id);
    this.verlauf = this.verlauf.filter((s) => s !== this.song);
    const mal = (this.kaputt.get(this.song!.id) ?? 0) + 1;
    this.kaputt.set(this.song!.id, mal);
    if (mal < 2) this.stapel.unshift(this.song!);
    const uebersprungen = this.uebersprungen;
    this.ziehe();
    this.uebersprungen = uebersprungen;
    if (++this.tonFehler >= 3) {
      this.tonFehler = 0;
      this.setzePause('ton');
    } else this.geaendert();
  }

  private pruefeZug(id: string, nr: number, vorab = false) {
    if (this.pause) nein('Das Spiel ist gerade angehalten.');
    if (nr !== this.nr || !(this.phase === 'PLATZIEREN' || (vorab && this.phase === 'HOEREN'))) nein(this.phase === 'HOEREN' ? 'Hör erst kurz rein.' : 'Zu spät, die Zeit ist um.');
    if (id !== this.aktiv) nein('Du bist gerade nicht dran.');
    return this.finde(id);
  }

  private pruefeLuecke(luecke: unknown): number {
    const n = this.finde(this.aktiv!).karten.length;
    if (typeof luecke !== 'number' || !Number.isInteger(luecke) || luecke < 0 || luecke > n) return nein('Diese Lücke gibt es nicht.');
    return luecke;
  }

  /** Zwischenstand beim Ziehen und Tippen, schon während des Hörens. Gilt auch, wenn die Zeit abläuft. */
  entwurf(id: string, nr: number, e: { luecke?: number | null; titel?: string; interpret?: string }) {
    this.pruefeZug(id, nr, true);
    if (e.titel !== undefined) this.text.titel = e.titel.slice(0, 80);
    if (e.interpret !== undefined) this.text.interpret = e.interpret.slice(0, 80);
    if (e.luecke !== undefined) {
      this.luecke = e.luecke === null ? null : this.pruefeLuecke(e.luecke);
      this.geaendert();
    }
  }

  bestaetige(id: string, nr: number, e: { luecke: number; titel?: string; interpret?: string }) {
    this.pruefeZug(id, nr);
    this.luecke = this.pruefeLuecke(e.luecke);
    if (e.titel !== undefined) this.text.titel = e.titel.slice(0, 80);
    if (e.interpret !== undefined) this.text.interpret = e.interpret.slice(0, 80);
    this.schliesseAb();
    this.geaendert();
  }

  ueberspringe(id: string, nr: number) {
    const s = this.pruefeZug(id, nr);
    if (s.chips < 1) nein('Dafür brauchst du einen Chip.');
    if (!this.stapel.length) nein('Das ist die letzte Karte, die musst du spielen.');
    s.chips--;
    const weg = karteVon(this.song!);
    this.tonFehler = 0;
    this.ziehe();
    this.uebersprungen = weg;
    this.geaendert();
  }

  private schliesseAb() {
    this.stoppe();
    // Auch ohne gelegte Karte dürfen die anderen ran, sonst wäre Abwarten der beste Schutz vor Einspruch
    this.phase = 'EINSPRUCH';
    if (!this.koennenEinsprechen().length) return this.loeseAuf();
    this.stelle(this.koennenEinsprechen(true).length ? this.einspruchSek * 1000 : REGELN.einspruchLeerMs, () => this.loeseAuf());
  }

  private koennenEinsprechen(nurVerbundene = false) {
    return this.spieler.filter(
      (s) => s.id !== this.aktiv && s.chips > 0 && (s.verbunden || !nurVerbundene) && !this.gepasst.has(s.id) && !this.einsprueche.some((e) => e.spieler === s.id),
    );
  }

  /** `gerade`: Eben kam ein Einspruch. Dann bleibt kurz Zeit, ihn auf dem Bildschirm zu sehen. */
  private pruefeEinspruchFertig(gerade = false) {
    const luecken = this.finde(this.aktiv!).karten.length + 1;
    if (this.koennenEinsprechen(true).length && this.einsprueche.length < luecken - (this.luecke === null ? 0 : 1)) return;
    if (!gerade) return this.loeseAuf();
    const rest = this.uhr ? this.uhr.ende - Date.now() : 0;
    this.stelle(Math.max(0, Math.min(rest, REGELN.einspruchZeigenMs)), () => this.loeseAuf());
  }

  private pruefeEinspruch(id: string, nr: number) {
    const s = this.finde(id);
    if (this.pause) nein('Das Spiel ist gerade angehalten.');
    if (nr !== this.nr || this.phase !== 'EINSPRUCH') nein('Zu spät, die Karte ist schon aufgedeckt.');
    if (id === this.aktiv) nein('Gegen dich selbst geht kein Einspruch.');
    if (this.einsprueche.some((e) => e.spieler === id)) nein('Du hast schon Einspruch eingelegt.');
    return s;
  }

  erhebeEinspruch(id: string, nr: number, lueckeRoh: number) {
    const s = this.pruefeEinspruch(id, nr);
    if (s.chips < 1) nein('Dafür brauchst du einen Chip.');
    const luecke = this.pruefeLuecke(lueckeRoh);
    if (luecke === this.luecke) nein('Da liegt die Karte schon. Wähl eine andere Lücke.');
    if (this.einsprueche.some((e) => e.luecke === luecke)) nein('Da war jemand schneller. Wähl eine andere Lücke.');
    s.chips--;
    this.gepasst.delete(id);
    this.einsprueche.push({ spieler: id, luecke });
    this.pruefeEinspruchFertig(true);
    this.geaendert();
  }

  passe(id: string, nr: number) {
    this.pruefeEinspruch(id, nr);
    this.gepasst.add(id);
    this.pruefeEinspruchFertig();
    this.geaendert();
  }

  private loeseAuf() {
    this.stoppe();
    const song = this.song!;
    const aktiv = this.finde(this.aktiv!);
    const vorher = [...aktiv.karten];
    const richtig = this.luecke !== null && lueckePasst(vorher, this.luecke, song.jahr);
    const einsprueche = this.einsprueche.map((e) => ({ ...e, richtig: lueckePasst(vorher, e.luecke, song.jahr) }));
    const gewinner = richtig ? aktiv.id : (einsprueche.find((e) => e.richtig)?.spieler ?? null);
    const karte = karteVon(song);

    if (gewinner) this.finde(gewinner).geholt.push(song.id);
    if (gewinner === aktiv.id) aktiv.karten.splice(this.luecke!, 0, karte);
    else if (gewinner) {
      const g = this.finde(gewinner);
      const stelle = g.karten.findIndex((k) => k.jahr > song.jahr);
      g.karten.splice(stelle < 0 ? g.karten.length : stelle, 0, karte);
    }

    const titelOk = passt(this.text.titel, song.titel, song.titelAuch, this.alleTitel);
    const interpretOk = passtInterpret(this.text.interpret, song.interpret, song.interpretAuch, this.alleInterpreten);
    const chipBekommen = (this.chipLeicht ? titelOk || interpretOk : titelOk && interpretOk) && aktiv.chips < REGELN.maxChips;
    if (chipBekommen) aktiv.chips++;

    this.aufloesung = {
      karte, aktiv: aktiv.id, zeitleiste: vorher, luecke: this.luecke, richtig, gewinner, einsprueche,
      text: { ...this.text, titelOk, interpretOk }, chipBekommen,
    };
    this.sieger = this.spieler.filter((s) => s.karten.length >= this.ziel).map((s) => s.id);
    this.phase = 'AUFLOESUNG';
    this.stelle(REGELN.aufloesungMs, () => this.gehWeiter());
  }

  weiter(nr: number, id?: string) {
    if (nr !== this.nr || this.phase !== 'AUFLOESUNG') return;
    if (this.pause) nein('Das Spiel ist gerade angehalten.');
    if (id !== undefined && id !== this.aktiv) nein('Weiter geht es beim aktiven Spieler oder am Host.');
    this.gehWeiter();
    this.geaendert();
  }

  private gehWeiter() {
    if (this.sieger.length) return this.beende();
    const i = this.spieler.findIndex((s) => s.id === this.aktiv);
    this.beginneZug(this.spieler[(i + 1) % this.spieler.length]!.id);
  }

  /** Der aktive Spieler ist weg: Der Host gibt an den Nächsten weiter, ohne ihn hinauszuwerfen */
  gibWeiter(nr: number) {
    if (nr !== this.nr || (this.phase !== 'HOEREN' && this.phase !== 'PLATZIEREN')) return;
    if (this.pause) nein('Das Spiel ist gerade angehalten.');
    this.gehWeiter();
    this.geaendert();
  }

  private beende() {
    this.stoppe();
    this.pause = null;
    this.phase = 'ENDE';
    this.aktiv = null;
    this.aufloesung = null;
    this.kuere();
  }

  /** Legt die Songs der Sieger auf, von vorn. Hat niemand etwas geholt, bleibt es bei der Lobbymusik. */
  private legeSiegerlieder() {
    this.reihe = this.siegerlieder();
    this.liedAus = false;
    this.legeAuf(this.reihe[0]);
  }
  private siegerlieder(): Song[] {
    const ids = this.spieler.filter((s) => this.sieger.includes(s.id)).flatMap((s) => s.geholt);
    return ids.flatMap((id) => this.songs.find((s) => s.id === id) ?? []);
  }
  private legeAuf(song: Song | undefined) {
    this.song = song ?? null;
    this.audio = this.song && zufallsHex(12);
  }

  /** Jemand sucht sich am Ende einen Song aus: aus der Liste aller Songs oder von den Karten der Sieger. Danach geht es dort weiter. */
  spieleLied(id: string, ausVerlauf: boolean) {
    if (this.phase !== 'ENDE') nein('Songs aussuchen geht erst am Ende.');
    const reihe = ausVerlauf ? this.verlauf : this.siegerlieder();
    // Die Startkarte hat niemand geholt, anhören darf man sie trotzdem
    const karte = !ausVerlauf && this.spieler.some((s) => this.sieger.includes(s.id) && s.karten.some((k) => k.id === id));
    const song = reihe.find((s) => s.id === id) ?? (karte ? this.songs.find((s) => s.id === id) : undefined) ?? nein('Diesen Song gibt es hier nicht.');
    this.reihe = reihe;
    this.liedAus = this.stumm = false;
    this.legeAuf(song);
    this.geaendert();
  }

  /** Musik am Ende anhalten und weiterlaufen lassen */
  setzeLiedAus(an: boolean) {
    if (this.phase !== 'ENDE' || !this.song || an === this.liedAus) return;
    this.liedAus = an;
    // Wer auf Play drückt, will etwas hören
    if (!an) this.stumm = false;
    this.geaendert();
  }

  /** Das Lied zu diesem Schlüssel ist zu Ende */
  naechstesSiegerlied(audio: string) {
    if (this.phase !== 'ENDE' || !this.audio || audio !== this.audio) return;
    this.legeAuf(this.naechster);
    this.geaendert();
  }

  /** Was nach dem laufenden Song kommt, zum Vorladen */
  get naechster(): Song | undefined {
    if (this.phase !== 'ENDE') return this.stapel.at(-1);
    const l = this.reihe;
    return l[(l.indexOf(this.song!) + 1) % Math.max(1, l.length)];
  }

  /** Stapel leer oder Mitspieler weg: Die meisten Karten gewinnen, Gleichstand teilt sich den Sieg */
  private kuere() {
    if (!this.sieger.length) {
      const max = Math.max(0, ...this.spieler.map((s) => s.karten.length));
      this.sieger = this.spieler.filter((s) => s.karten.length === max).map((s) => s.id);
    }
    this.legeSiegerlieder();
  }

  nochmal() {
    if (this.phase !== 'ENDE') nein('Das Spiel läuft noch.');
    this.zurueckZurLobby();
  }

  brichAb() {
    if (!this.laeuft) nein('Es läuft kein Spiel.');
    this.zurueckZurLobby();
  }

  private zurueckZurLobby() {
    this.stoppe();
    this.pause = null;
    this.phase = 'LOBBY';
    this.song = this.audio = this.aktiv = this.aufloesung = this.uebersprungen = null;
    this.luecke = null;
    this.einsprueche = [];
    this.gepasst.clear();
    this.sieger = [];
    for (const s of this.spieler) {
      s.karten = [];
      s.geholt = [];
      s.chips = 0;
    }
    this.geaendert();
  }

  /* ---------- Sichern, damit ein Neustart des Servers den Abend nicht löscht ---------- */

  sichern() {
    return {
      stumm: this.stumm, pause: this.pause, luecke: this.luecke, text: this.text,
      code: this.code, hostToken: this.hostToken, phase: this.phase, nr: this.nr, auswahl: this.auswahl, chipLeicht: this.chipLeicht, einspruchSek: this.einspruchSek, ziel: this.ziel,
      spieler: this.spieler, aktiv: this.aktiv, song: this.song?.id ?? null, stapel: this.stapel.map((s) => s.id),
      gespielt: [...this.gespielt], verlauf: this.verlauf.map((s) => s.id), sieger: this.sieger, einsprueche: this.phase === 'EINSPRUCH' ? this.einsprueche.map((e) => e.spieler) : [],
    };
  }

  static lade(d: ReturnType<Spiel['sichern']>, songs: Song[], geaendert: () => void): Spiel {
    const sp = new Spiel(d.code, songs, geaendert);
    const nach = new Map(songs.map((s) => [s.id, s]));
    sp.hostToken = d.hostToken;
    // Ältere Sicherungen kennen manches noch nicht
    sp.auswahl = d.auswahl ?? ALLES;
    sp.anzahl = waehleSongs(songs, sp.auswahl).length;
    sp.chipLeicht = d.chipLeicht ?? false;
    sp.einspruchSek = d.einspruchSek ?? sp.einspruchSek;
    sp.stumm = d.stumm ?? false;
    sp.ziel = d.ziel;
    sp.nr = d.nr;
    sp.spieler = d.spieler.map((s) => ({ ...s, geholt: s.geholt ?? [], verbunden: false }));
    sp.stapel = d.stapel.flatMap((id) => nach.get(id) ?? []);
    sp.gespielt = new Set(d.gespielt);
    sp.verlauf = (d.verlauf ?? []).flatMap((id) => nach.get(id) ?? []);
    sp.sieger = d.sieger;
    sp.phase = d.phase;
    sp.aktiv = d.aktiv;
    if (sp.phase === 'ENDE') sp.legeSiegerlieder();
    if (sp.laeuft) {
      if (d.phase === 'AUFLOESUNG') sp.gehWeiter();
      else {
        // Der angefangene Zug beginnt mit demselben Song von vorn, gesetzte Einspruch-Chips gibt es zurück
        for (const id of d.einsprueche) sp.finde(id).chips++;
        const song = d.song && nach.get(d.song);
        if (song) sp.stapel.push(song);
        sp.ziehe();
        if (song) {
          sp.luecke = d.luecke ?? null;
          sp.text = d.text ?? sp.text;
        }
      }
      // Wer von Hand angehalten hat, will auch nach dem Neustart selbst weitermachen
      sp.setzePause(d.pause === 'hand' ? 'hand' : 'host');
    }
    return sp;
  }

  /* ---------- Sicht ---------- */

  sicht(fuer: { host: true } | { spieler: string }): Stand {
    // Die stille Wartezeit auf den Ton ist keine Uhr für die Spieler
    const u = this.phase === 'HOEREN' && !this.hoert ? null : this.uhr;
    const stand: Stand = {
      code: this.code,
      phase: this.phase,
      nr: this.nr,
      restMs: u ? (u.t ? Math.max(0, u.ende - Date.now()) : u.rest) : null,
      dauerMs: u?.dauer ?? null,
      pause: this.pause,
      stumm: this.stumm,
      auswahl: this.auswahl,
      anzahl: this.anzahl,
      chipLeicht: this.chipLeicht,
      einspruchSek: this.einspruchSek,
      ziel: this.ziel,
      spieler: this.spieler.map(({ tokens: _, geholt: __, ...s }) => s),
      aktiv: this.aktiv,
      luecke: this.luecke,
      einsprueche: this.einsprueche,
      gepasst: [...this.gepasst],
      uebersprungen: this.uebersprungen,
      aufloesung: this.aufloesung,
      sieger: this.phase === 'ENDE' ? this.sieger : [],
      siegerlied: this.phase === 'ENDE' ? (this.song?.id ?? null) : null,
      liedAus: this.liedAus,
      verlauf: this.phase === 'ENDE' ? this.verlauf.map(({ id, titel, interpret, jahr }) => ({ id, titel, interpret, jahr })) : [],
      uebrig: this.stapel.length,
    };
    if ('host' in fuer) stand.audio = this.audio;
    else stand.ich = { id: fuer.spieler, ...(fuer.spieler === this.aktiv ? this.text : { titel: '', interpret: '' }) };
    return stand;
  }
}
