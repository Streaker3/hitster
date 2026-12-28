import { PAPIER, PI, TINTE, fm, kl, mi, rnd } from './malen';
import { Takt, lautheit } from './takt';

/** Schlussbild: Rechts ein schiefes Haus, links eine Lautsprecherbox, gezeichnet wie die Brille. Im Takt
 *  der Musik gehen die Fenster in wechselnden Formen an und aus, und die Membran wird größer und kleiner. */
type X = CanvasRenderingContext2D;
type P = readonly [number, number];
type Muster = (c: number, r: number, takt: number, pegel: Float32Array) => boolean;

/** Fenster: vorn 5 Spalten, um die Ecke noch 2 */
const VORN = 5, SP = 7, ZE = 11;
const HERZ = ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'];
const NOTE = ['..#####', '..#...#', '..#...#', '..#...#', '..#...#', '###.###', '###.###'];
const LACHT = ['.......', '.##.##.', '.##.##.', '.......', '#.....#', '##...##', '.#####.'];
/** Bild aus 7 × 7 Fenstern. Jeden vierten Schlag tauschen Bild und Rest die Rollen. */
const bild = (b: string[]): Muster => (c, r, takt) => (b[r - 1]?.[c] === '#') !== (takt % 4 === 3);
const MUSTER: Muster[] = [
  // Ausschlag wie an der Anlage, von unten nach oben
  (c, r, _, pegel) => (pegel[Math.abs(c - 3) * 5 + 1] ?? 0) * 1.25 * ZE > ZE - 1 - r,
  bild(HERZ),
  // Stockwerke wandern nach oben
  (_, r, takt) => (r + takt) % 4 < 2,
  // Schachbrett, kippt mit jedem Schlag
  (c, r, takt) => (c + r + takt) % 2 === 0,
  bild(NOTE),
  // Schräge Bänder
  (c, r, takt) => (c + r + takt) % 4 < 2,
  // Ringe von der Mitte aus
  (c, r, takt) => (Math.floor(Math.hypot(c - 3, (r - 5) * 0.8)) - takt + 400) % 3 > 0,
  bild(LACHT),
  // Mal hier, mal dort
  (c, r, takt) => rnd(c * 17 + r * 31 + takt * 7) > 0.5,
];
/** So viele Schläge bleibt ein Muster */
const SCHLAEGE = 8;
const DUNKEL = fm(TINTE, PAPIER, 0.14), SEITE = fm(TINTE, PAPIER, 0.07), LINIE = fm(TINTE, PAPIER, 0.5);

/** Umriss, von Hand gezeichnet: Links knickt die Kante nach innen, rechts ist sie nur schief. */
const DACH: P = [1492, 306], DELLE: P = [1532, 610], FUSS: P = [1486, 1120], ECKE_O: P = [1748, 262], ECKE_U: P = [1762, 1120], HINTEN_O: P = [1886, 330], HINTEN_U: P = [1872, 1120];
const zw = (a: P, b: P, k: number): P => [mi(a[0], b[0], k), mi(a[1], b[1], k)];
const links = (v: number) => { const k = (DELLE[1] - DACH[1]) / (FUSS[1] - DACH[1]); return v < k ? zw(DACH, DELLE, v / k) : zw(DELLE, FUSS, (v - k) / (1 - k)); };
const wackel = (i: number) => (rnd(i) - 0.5) * 2;

/** Alle Fenster als Vierecke: ähnlich, aber keins wie das andere */
const FENSTER: P[][] = Array.from({ length: SP * ZE }, (_, i) => {
  const c = i % SP, r = Math.floor(i / SP), vorn = c < VORN;
  const an = (u: number, v: number): P => (vorn ? zw(links(v), zw(ECKE_O, ECKE_U, v), u) : zw(zw(ECKE_O, ECKE_U, v), zw(HINTEN_O, HINTEN_U, v), u));
  const n = vorn ? VORN : SP - VORN, k = vorn ? c : c - VORN;
  return ([[0.17, 0.2], [0.83, 0.2], [0.83, 0.84], [0.17, 0.84]] as const).map(([a, b], e) => {
    const s = i * 11 + e * 3;
    return an(0.04 + (0.92 * (k + a + wackel(s) * 0.085)) / n, 0.045 + (0.83 * (r + b + wackel(s + 1) * 0.1)) / ZE);
  });
});

const flaeche = (x: X, ps: readonly P[]) => { x.beginPath(); for (const p of ps) x.lineTo(...p); x.closePath(); };
const strich = (x: X, ps: readonly P[]) => { x.beginPath(); for (const p of ps) x.lineTo(...p); x.stroke(); };
/** Kreis aus freier Hand */
function kreis(x: X, r: number, eigen: number) {
  x.beginPath();
  for (let i = 0; i < 48; i++) { const a = (i / 48) * 2 * PI, q = r * (1 + 0.013 * Math.sin(2 * a + eigen) + 0.009 * Math.sin(3 * a + eigen * 2.3)); x.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
  x.closePath();
}
/** Ankommen, übers Ziel schießen, auspendeln */
const schwung = (t: number) => (t <= 0 ? 0 : 1 - Math.exp(-5.5 * t) * Math.cos(10 * t));

export function machLichter() {
  const zaehler = new Takt(), welle = new Float32Array(2048);
  let takt = 0, schlag = 0, puls = 0, weit = 0;

  /** Schläge des Songs. Bis das Tempo gefunden ist, und in der Fanfare, geht es im Halbsekundentakt. */
  function zaehle(t: number, lauscher: AnalyserNode | null) {
    let jetzt = false;
    if (lauscher) { lauscher.getFloatTimeDomainData(welle); jetzt = zaehler.nimm(t, lautheit(welle)); }
    if (jetzt || (!zaehler.laenge && t - schlag > 0.5)) { takt++; schlag = t; puls = 1; }
  }

  return (x: X, { t, dt, pegel, bass, lauscher, seit, still, rand }: { t: number; dt: number; pegel: Float32Array; bass: number; lauscher: AnalyserNode | null; /** Sekunden seit dem Sieg */ seit: number; still: boolean; /** Bild ist so viel breiter als die Bühne, je Seite */ rand: number }) => {
    let summe = 0;
    for (const p of pegel) summe += p;
    const spielt = summe / pegel.length > 0.03 || seit < 4.1;
    if (!still && spielt) zaehle(t, lauscher);
    puls *= Math.exp(-dt * 6);
    weit = still ? 0.4 : mi(weit, spielt ? Math.max(puls, bass * 0.75) : 0, kl(dt * 24));
    const aussen = Math.min(rand, 90);

    /* ---------- Haus: schießt von unten hoch und schwankt aus ---------- */
    const h = still ? 9 : seit - 0.7;
    if (h > 0) {
      x.save();
      x.translate(1690 + aussen, 1010 + (1 - schwung(h)) * 860);
      x.transform(1, 0, still ? 0 : Math.exp(-2.6 * h) * Math.sin(9 * h) * 0.16, 1, 0, 0);
      const streck = still ? 1 : 1 + Math.exp(-5 * h) * Math.cos(10 * h + 0.6) * 0.18 + weit * 0.01;
      x.scale(2 - streck, streck);
      x.translate(-1690, -1010);
      // Schornstein und Antenne, auch schief
      x.fillStyle = TINTE;
      flaeche(x, [[1566, 310], [1560, 226], [1606, 220], [1614, 300]]); x.fill();
      flaeche(x, [[1552, 232], [1550, 214], [1614, 206], [1617, 224]]); x.fill();
      x.strokeStyle = TINTE; x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round';
      strich(x, [[1804, 300], [1812, 196]]); strich(x, [[1788, 216], [1834, 210]]); strich(x, [[1794, 236], [1828, 232]]);
      flaeche(x, [DACH, ECKE_O, ECKE_U, FUSS, DELLE]); x.fillStyle = TINTE; x.fill(); x.stroke();
      flaeche(x, [ECKE_O, HINTEN_O, HINTEN_U, ECKE_U]); x.fillStyle = SEITE; x.fill(); x.stroke();
      // Dachkante, nicht ganz bis zur Ecke gezogen
      x.strokeStyle = LINIE; x.lineWidth = 3;
      strich(x, [[1504, 322], [1744, 281]]); strich(x, [[1757, 284], [1878, 346]]); strich(x, [[1750, 292], [1757, 640], [1762, 1010]]);
      const m = still ? MUSTER[1]! : MUSTER[Math.floor(takt / SCHLAEGE) % MUSTER.length]!;
      FENSTER.forEach((f, i) => {
        const c = i % SP, r = Math.floor(i / SP);
        // Beim Einzug gehen die Lichter von unten nach oben an. Ohne Musik brennt nur hier und da eins.
        const an = h < 0.75 + (ZE - r) * 0.05 ? false : spielt || still ? m(c, r, takt, pegel) : rnd(c * 13 + r * 29 + Math.floor(t / 7 + rnd(c + r * 9))) > 0.75;
        flaeche(x, f); x.fillStyle = an ? PAPIER : DUNKEL; x.fill();
        // Manche haben eine Sprosse
        if (rnd(i * 5 + 2) > 0.45) { x.strokeStyle = TINTE; x.lineWidth = 3; const k = 0.4 + rnd(i) * 0.25; strich(x, i % 3 ? [zw(f[0]!, f[1]!, k), zw(f[3]!, f[2]!, k + 0.05)] : [zw(f[0]!, f[3]!, k), zw(f[1]!, f[2]!, k - 0.05)]); }
      });
      x.restore();
    }

    /* ---------- Box: rutscht von links herein, kippt nach vorn und fällt zurück ---------- */
    const b = still ? 9 : seit - 0.3;
    if (b > 0) {
      x.save();
      x.translate(400 - aussen - (1 - Math.min(1, schwung(b) * 1.02)) * 640, 1010);
      x.rotate(still ? 0 : Math.abs(Math.exp(-2.8 * b) * Math.sin(7 * b)) * 0.3);
      x.translate(-400, 0);
      x.lineJoin = 'round'; x.lineWidth = 5; x.strokeStyle = TINTE;
      flaeche(x, [[46, -556], [98, -596], [92, 110], [42, 110]]); x.fillStyle = SEITE; x.fill(); x.stroke();
      flaeche(x, [[98, -596], [392, -574], [384, -300], [400, 110], [92, 110]]); x.fillStyle = TINTE; x.fill(); x.stroke();
      x.strokeStyle = LINIE; x.lineWidth = 3;
      flaeche(x, [[116, -570], [374, -552], [367, -300], [378, -8], [112, -6]]); x.stroke();
      // Membran in der Mitte: wird mit dem Bass größer und kleiner
      x.translate(243, -330);
      const g = 0.7 + weit * 0.52;
      x.strokeStyle = PAPIER; x.lineWidth = 5; kreis(x, 110, 0.4); x.stroke();
      x.fillStyle = DUNKEL; kreis(x, 82 * g, 1.7); x.fill();
      x.strokeStyle = PAPIER; x.lineWidth = 4; x.stroke();
      x.strokeStyle = LINIE; x.lineWidth = 3; kreis(x, 62 * g, 3.1); x.stroke();
      x.fillStyle = PAPIER; kreis(x, 36 * g * g, 4.4); x.fill();
      x.restore();
    }
  };
}
