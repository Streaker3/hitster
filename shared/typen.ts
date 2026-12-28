export type Phase = 'LOBBY' | 'HOEREN' | 'PLATZIEREN' | 'EINSPRUCH' | 'AUFLOESUNG' | 'ENDE';

export const REGELN = {
  startChips: 2,
  maxChips: 5,
  hoerenMs: 3000,
  platzierenMs: 60_000,
  einspruchMs: 10_000,
  /** Wählbare Einspruchszeiten in Sekunden */
  einspruchZeiten: [5, 10, 15, 20, 30, 45, 60],
  /** So lange bleibt der letzte mögliche Einspruch zu sehen, bevor aufgelöst wird */
  einspruchZeigenMs: 1600,
  /** Sind alle weg, die Einspruch erheben könnten, bleibt nur kurz Zeit zum Wiederkommen */
  einspruchLeerMs: 3000,
  aufloesungMs: 30_000,
  /** So lange wartet der Server darauf, dass der Host die Musik wirklich spielt */
  tonWarteMs: 25_000,
  /** Der Bildschirm macht es bei der Auflösung kurz spannend, die Handys zeigen das Ergebnis erst danach */
  spannungMs: 2600,
  maxName: 12,
  minSpieler: 2,
  maxSpieler: 8,
  zielMin: 3,
  zielMax: 15,
} as const;

/** Druckfarben. Alle liegen gut auf Papier und sind auch klein auseinanderzuhalten. */
export const FARBEN = ['#e8582c', '#2c5f9e', '#7c9a35', '#dd7f9b', '#6a4696', '#dfa127', '#2f8579', '#8c5a3a'] as const;

/** Jahrzehnte zur Auswahl. 1960 nimmt alles Ältere mit. */
export const JAHRE = { 1960: 'Bis 60er', 1970: '70er', 1980: '80er', 1990: '90er', 2000: '2000er', 2010: '2010er', 2020: '2020er' } as const;
export const RICHTUNGEN = { pop: 'Pop', rock: 'Rock', dance: 'Dance', schlager: 'Schlager', hiphop: 'Hip-Hop & Soul' } as const;
export type Richtung = keyof typeof RICHTUNGEN;
export const SPRACHEN = { alle: 'Alle', deutsch: 'Deutsch', international: 'International' } as const;
export type Sprache = keyof typeof SPRACHEN;

/** Welche Songs mitspielen. Eine leere Liste heißt: alle. */
export interface Auswahl {
  jahre: number[];
  richtungen: Richtung[];
  sprache: Sprache;
}

/** Eine aufgedeckte Karte. Verdeckte Karten verlassen den Server nie. */
export interface Karte {
  id: string;
  titel: string;
  interpret: string;
  jahr: number;
  cover?: string;
}

export interface Song extends Karte {
  titelAuch: string[];
  interpretAuch: string[];
  deutsch: boolean;
  richtung: Richtung;
  audioUrl: string;
  itunesId?: number;
}

export interface SpielerSicht {
  id: string;
  name: string;
  farbe: string;
  chips: number;
  karten: Karte[];
  verbunden: boolean;
}

export interface Aufloesung {
  karte: Karte;
  aktiv: string;
  /** Zeitleiste des aktiven Spielers vor der Auflösung, damit man sieht, warum es (nicht) passte */
  zeitleiste: Karte[];
  luecke: number | null;
  richtig: boolean;
  /** Wer die Karte bekommt, null = fliegt raus */
  gewinner: string | null;
  einsprueche: { spieler: string; luecke: number; richtig: boolean }[];
  text: { titel: string; interpret: string; titelOk: boolean; interpretOk: boolean };
  chipBekommen: boolean;
}

/** host: Bildschirm weg, hand: jemand hat gedrückt, ton: Musik lädt nicht, leer: kein Handy verbunden */
export type PauseGrund = 'host' | 'hand' | 'ton' | 'leer';

export interface Stand {
  code: string;
  phase: Phase;
  /** Laufende Nummer der gezogenen Karte. Jede Aktion nennt sie, damit verspätete Klicks nicht den nächsten Zug treffen. */
  nr: number;
  restMs: number | null;
  dauerMs: number | null;
  pause: PauseGrund | null;
  /** Ton am großen Bildschirm aus, von jedem Handy zu schalten */
  stumm: boolean;
  auswahl: Auswahl;
  /** So viele Songs passen zur Auswahl */
  anzahl: number;
  /** Titel oder Interpret reicht schon für einen Chip */
  chipLeicht: boolean;
  /** So viele Sekunden bleiben für einen Einspruch */
  einspruchSek: number;
  ziel: number;
  spieler: SpielerSicht[];
  aktiv: string | null;
  luecke: number | null;
  einsprueche: { spieler: string; luecke: number }[];
  gepasst: string[];
  uebersprungen: Karte | null;
  aufloesung: Aufloesung | null;
  sieger: string[];
  /** Song, der am Ende gerade läuft */
  siegerlied: string | null;
  /** Die Musik am Ende ist angehalten */
  liedAus: boolean;
  /** Am Ende: alle Songs dieser Runde, in der Reihenfolge, in der sie liefen */
  verlauf: Karte[];
  uebrig: number;
  /** Nur im Host-Stand: Schlüssel für /audio/<code>/<schluessel> */
  audio?: string | null;
  /** Nur im eigenen Stand */
  ich?: { id: string; titel: string; interpret: string };
}

export type Antwort<T = object> = ({ ok: true } & T) | { ok: false; fehler: string; /** Nur die Leitung hakt, der Server hat nichts abgelehnt */ netz?: true };
