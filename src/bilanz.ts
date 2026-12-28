import type { SpielerSicht, Stand } from '../shared/typen';
import { REGELN } from '../shared/typen';
import { GUT, SCHLECHT, TINTE } from './malen';

/** Millisekunden seit Beginn der laufenden Phase, auch nach dem Neuladen richtig */
export const phasenZeit = (stand: Stand, empfangen: number) =>
  stand.restMs === null || stand.dauerMs === null ? Infinity : stand.dauerMs - stand.restMs + (stand.pause ? 0 : performance.now() - empfangen);

/** Sekunden der Auflösung, in denen die beiden Hälften der Jahreszahl einschlagen */
export const EINSCHLAG = [1.42, 1.82] as const;

/** Geschnappte Karte: Sekunden nach dem Urteil, zu denen sie losfliegt und beim Namen ankommt */
export const KLAU = { ab: 1.1, an: 2 } as const;

/** Farbe des Hintergrunds: wer dran ist, danach Grün, Rot oder die Farbe dessen, der sich die Karte schnappt. null: Papier */
export function grundfarbe(stand: Stand, offen: boolean): string | null {
  const von = (id: string | null) => stand.spieler.find((s) => s.id === id)?.farbe ?? null;
  const a = stand.phase === 'AUFLOESUNG' ? stand.aufloesung : null;
  if (!a) return stand.phase === 'LOBBY' || stand.phase === 'ENDE' ? null : von(stand.aktiv);
  return !offen ? TINTE : a.richtig ? GUT : a.gewinner ? von(a.gewinner) : SCHLECHT;
}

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
