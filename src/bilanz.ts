import type { SpielerSicht, Stand } from '../shared/typen';
import { REGELN } from '../shared/typen';
import { GUT, LILA, PAPIER, SCHLECHT, SENF, TINTE, fm, hell } from './malen';

/** Millisekunden seit Beginn der laufenden Phase, auch nach dem Neuladen richtig */
export const phasenZeit = (stand: Stand, empfangen: number) =>
  stand.restMs === null || stand.dauerMs === null ? Infinity : stand.dauerMs - stand.restMs + (stand.pause ? 0 : performance.now() - empfangen);

/** Sekunden der Auflösung, in denen die beiden Hälften der Jahreszahl einschlagen */
export const EINSCHLAG = [1.42, 1.82] as const;

/** Geschnappte Karte: Sekunden nach dem Urteil, zu denen sie losfliegt und beim Namen ankommt */
export const KLAU = { ab: 1.1, an: 2 } as const;

/** Hintergrund des großen Bildschirms: Grund, Strahlen und die Balken, die von außen zur Mitte dunkler werden */
export type Grund = [grund: string, strahlen: string, aussen: string, mitte: string];
/** Eine Spielerfarbe, blass aufs Papier gedruckt */
export const pastell = (f: string): Grund => [fm(f, PAPIER, 0.42), fm(f, PAPIER, 0.6), fm(f, PAPIER, 0.32), fm(f, PAPIER, 0.06)];
/** Papier mit einem Hauch der Farbe dessen, der dran ist. Nur das Urteil ist kräftig: Grün oder Rot. */
export function grundton(stand: Stand, offen: boolean): Grund {
  const von = (id: string | null) => stand.spieler.find((s) => s.id === id)?.farbe ?? SENF;
  if (stand.phase === 'ENDE') return [SENF, fm(SENF, PAPIER, 0.4), SENF, SENF];
  const a = stand.phase === 'AUFLOESUNG' ? stand.aufloesung : null;
  if (!a) { const f = von(stand.aktiv); return [PAPIER, fm(PAPIER, f, 0.24), fm(PAPIER, f, 0.4), fm(PAPIER, f, 0.76)]; }
  /** Auf dunklem Grund alle gleich */
  const satt = (g: string, s: string): Grund => { const b = fm(g, LILA, 0.35); return [g, s, b, b]; };
  if (!offen) return satt(TINTE, fm(TINTE, LILA, 0.22));
  if (!a.richtig && a.gewinner) return pastell(von(a.gewinner));
  const f = a.richtig ? GUT : SCHLECHT;
  return satt(fm(f, TINTE, 0.12), f);
}
export const istDunkel = (g: Grund) => hell(g[0]) < 0.45;

/** Ist das Ergebnis der Auflösung schon gezeigt? Vorher darf nirgends ein neuer Stand zu sehen sein. */
export const aufgedeckt = (stand: Stand, empfangen: number) => stand.phase !== 'AUFLOESUNG' || phasenZeit(stand, empfangen) >= REGELN.spannungMs;

/** Punktestand, wie er vor der Auflösung war */
export function vorDerAufloesung(stand: Stand): SpielerSicht[] {
  const a = stand.aufloesung;
  if (!a) return stand.spieler;
  return stand.spieler.map((s) => ({
    ...s,
    karten: s.id === a.gewinner ? s.karten.filter((k) => k.id !== a.karte.id) : s.karten,
    chips: s.id === a.aktiv && a.chipBekommen ? s.chips - 1 : s.chips,
  }));
}

/** Plätze der Karten auf der Zeitleiste des großen Bildschirms (Bühne 1920 breit) */
export function leistenMasse(n: number, luecke: number | null) {
  const teile = n + (luecke === null ? 0 : 1);
  const abstand = 14;
  const w = Math.min(teile <= 5 ? 320 : 250, (1840 - (teile - 1) * abstand) / teile);
  const x0 = 960 - (teile * w + (teile - 1) * abstand) / 2;
  const platz = (i: number) => x0 + i * (w + abstand);
  const karte = (i: number) => platz(luecke !== null && i >= luecke ? i + 1 : i);
  return {
    w,
    /** freie Breite links und rechts neben den Karten */
    rand: x0 - 40,
    karte,
    /** linke Kante der gelegten Karte */
    gelegt: luecke === null ? 0 : platz(luecke),
    /** Mitte der Lücke i */
    luecke: (i: number) => (i === luecke ? platz(i) + w / 2 : i === 0 ? karte(0) - abstand / 2 : i === n ? karte(n - 1) + w + abstand / 2 : luecke !== null && i === luecke + 1 ? karte(i) - abstand / 2 : (karte(i - 1) + w + karte(i)) / 2),
  };
}
