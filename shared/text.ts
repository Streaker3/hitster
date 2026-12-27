/** Fuzzy-Vergleich für Titel und Interpret. Egal sind Groß/klein, Akzente, Satzzeichen, Klammern, Artikel, Zahl oder Zahlwort und kleine Tippfehler. */

const ARTIKEL = new Set(['the', 'a', 'an', 'der', 'die', 'das', 'ein', 'eine', 'and', 'und', 'n']);

/** Verschiedene Schreibweisen desselben Worts. Umlaute sind hier schon zu a/o/u geworden. */
const GLEICH: Record<string, string> = Object.fromEntries(
  Object.entries({
    '1': 'one eins', '2': 'two zwei to too', '3': 'three drei', '4': 'four for vier', '5': 'five funf', '6': 'six sechs', '7': 'seven sieben',
    '8': 'eight acht', '9': 'nine neun', '10': 'ten zehn', '50': 'fifty funfzig', '80': 'achtzig', '99': 'neunundneunzig', '1000': 'tausend',
    u: 'you', uare: 'youre', iam: 'im', mr: 'mister', nr: 'no number nummer', ur: 'your',
  }).flatMap(([ziel, worte]) => worte.split(' ').map((w) => [w, ziel])),
);

/** `lang`: ohne das Kürzen von ae/oe/ue und Zahlwörtern, für die Länge beim Tippfehler-Vergleich */
function worte(s: string, lang: boolean): string[] {
  const woerter = s
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'a')
    .replace(/\$/g, 's')
    .replace(/p!nk/g, 'pink')
    .replace(lang ? /ä/g : /ä|ae/g, 'a')
    .replace(lang ? /ö/g : /ö|oe/g, 'o')
    .replace(lang ? /ü/g : /ü|(?<!q)ue/g, 'u')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`´.]/g, '')
    .replace(/(\p{L})-(?=\p{L})/gu, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  const ohne = woerter.filter((w) => !ARTIKEL.has(w));
  return (ohne.length ? ohne : woerter).map((w) => (lang ? w : (GLEICH[w] ?? w)));
}

export const normalisiere = (s: string): string => worte(s, false).join('');
const langform = (s: string): string => worte(s, true).join('');
const sortiert = (s: string): string => worte(s, false).sort().join(' ');

/** Tippfehler zwischen zwei Wörtern: Buchstabe fehlt, zu viel, falsch oder mit dem Nachbarn vertauscht */
export function abstand(a: string, b: string): number {
  let davor: number[] = [];
  let vorher = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const zeile = [i];
    for (let j = 1; j <= b.length; j++) {
      zeile[j] = Math.min(vorher[j]! + 1, zeile[j - 1]! + 1, vorher[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) zeile[j] = Math.min(zeile[j]!, davor[j - 2]! + 1);
    }
    davor = vorher;
    vorher = zeile;
  }
  return vorher[b.length]!;
}

/** Erlaubte Tippfehler nach Länge. Kurze Namen müssen stimmen, sonst gälte Nena für Lena. */
const toleranz = (n: number) => (n <= 4 ? 0 : n <= 8 ? 1 : n <= 13 ? 2 : 3);
const ziffern = (s: string) => (s.match(/\d+/g) ?? []).join(' ');
/** Zahlen, die sicher als Zahl gemeint sind. „to“, „too“ und „for“ zählen nicht dazu. */
const zahlen = (s: string) => ziffern(normalisiere(s.replace(/\b(to|too|for)\b/gi, ' x ')));

export function aehnlich(eingabe: string, loesung: string): boolean {
  const e = normalisiere(eingabe);
  const l = normalisiere(loesung);
  if (!e || !l) return false;
  // Gleiche Wörter in anderer Reihenfolge: „Take me on“, „Mars Bruno“
  if (e === l || sortiert(eingabe) === sortiert(loesung)) return true;
  const gleicheZahlen = ziffern(e) === ziffern(l) || zahlen(eingabe) === zahlen(loesung);
  const ganz = langform(loesung);
  return gleicheZahlen && Math.min(abstand(e, l), abstand(langform(eingabe), ganz)) <= toleranz(ganz.length);
}

const FEAT = /\s[([]?(feat\.?|ft\.?|featuring)\s.*$/i;
const TRENNER = /\s*(?:&|,|\+|\/|\s(?:und|and|x|mit|with|vs\.?)\s)\s*/i;

/** Alle Schreibweisen, die für eine Lösung gelten: ganz, ohne Klammerteil, ohne „feat.“ und die Alternativen. */
export function varianten(loesung: string, auch: string[] = []): string[] {
  const alle = [loesung, ...auch].flatMap((s) => [s, s.replace(/\([^)]*\)|\[[^\]]*\]/g, ' '), s.replace(FEAT, '')]);
  return [...new Set(alle.map((s) => s.trim()).filter((s) => normalisiere(s)))];
}

/** `andere`: normalisierte Lösungen der übrigen Songs. Wer genau so eine tippt, meint die und hat sich nicht vertippt. */
export function passt(eingabe: string, loesung: string, auch: string[] = [], andere?: Set<string>): boolean {
  const v = varianten(loesung, auch);
  const trifft = (e: string) => {
    const n = normalisiere(e);
    if (andere?.has(n) && !v.some((x) => normalisiere(x) === n)) return false;
    return v.some((x) => aehnlich(e, x));
  };
  return trifft(eingabe) || trifft(eingabe.replace(FEAT, ''));
}

/** Wie `passt`, dazu dürfen mehrere Interpreten in beliebiger Reihenfolge stehen („Bruno Mars und Rosé“). */
export function passtInterpret(eingabe: string, loesung: string, auch: string[] = [], andere?: Set<string>): boolean {
  if (passt(eingabe, loesung, auch, andere)) return true;
  const teile = eingabe.replace(FEAT, '').split(TRENNER).filter((t) => normalisiere(t));
  return teile.length > 1 && teile.every((t) => passt(t, loesung, auch, andere));
}
