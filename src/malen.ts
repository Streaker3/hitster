/** Werkzeug zum Malen auf die Leinwand. Bildsprache: Siebdruck-Plakat, flache Druckfarben auf Papier. */
type X = CanvasRenderingContext2D;
export const PI = Math.PI;
export const PAPIER = '#f6e8c4', TINTE = '#211a26', ORANGE = '#e8582c', LILA = '#6a4696', SENF = '#dfa127', GUT = '#3f8a4f', SCHLECHT = '#c4321f';
export const kl = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mi = (a: number, b: number, k: number) => a + (b - a) * k;
export const st = (a: number, b: number, x: number) => { x = kl((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const aus = (a: number, b: number, x: number) => 1 - Math.pow(1 - kl((x - a) / (b - a)), 4);
export const feder = (a: number, b: number, x: number) => { x = kl((x - a) / (b - a)); return x ? 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2) : 0; };
export const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };

const hx = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
export const fm = (a: string, b: string, k: number) => { const p = hx(a), q = hx(b); return '#' + p.map((v, i) => Math.round(mi(v, q[i]!, k)).toString(16).padStart(2, '0')).join(''); };
export const fa = (c: string, a: number) => `rgba(${hx(c).join()},${a})`;
/** Wahrgenommene Helligkeit 0 bis 1 */
export const hell = (c: string) => { const [r, g, b] = hx(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };

/** Schriftfarbe, die auf dieser Fläche lesbar ist */
export const auf = (c: string) => (hell(c) > 0.55 ? TINTE : PAPIER);

export const lw = (w: number, h: number, f?: (x: X) => void) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  f?.(c.getContext('2d')!);
  return c;
};

/** h = Höhe der Großbuchstaben in Pixeln */
export const SCHRIFT = '"DIN Condensed","Barlow Condensed","Arial Narrow",sans-serif';
export const FO = (h: number) => `700 ${(h / 0.712).toFixed(1)}px ${SCHRIFT}`;
let mess: X | null = null;
export const br = (s: string, h: number) => { mess ??= lw(4, 4).getContext('2d')!; mess.font = FO(100); return (mess.measureText(s.toUpperCase()).width * h) / 100; };
/** Höhe, bei der der Text höchstens w breit ist */
export const pass = (s: string, h: number, w: number) => Math.min(h, (h * w) / Math.max(1, br(s, h)));

export function txt(x: X, s: string, cx: number, cy: number, h: number, { f = TINTE, al = 1 }: { f?: string; al?: number } = {}) {
  if (al <= 0) return;
  x.save();
  x.globalAlpha *= al;
  x.font = FO(h);
  x.textAlign = 'center';
  x.fillStyle = f;
  x.fillText(s.toUpperCase(), cx, cy + h / 2);
  x.restore();
}

/** Plakatschrift: Die zweite Farbe ist beim Drucken ein Stück verrutscht */
export function druck(x: X, s: string, cx: number, cy: number, h: number, { f = TINTE, u = ORANGE, k = 1, al = 1 }: { f?: string; u?: string; k?: number; al?: number } = {}) {
  if (k <= 0 || al <= 0 || !s) return;
  const v = Math.max(2.5, h * 0.05);
  x.save();
  x.translate(cx, cy);
  x.scale(k, k);
  txt(x, s, v, v, h, { f: u, al });
  txt(x, s, 0, 0, h, { f, al });
  x.restore();
}

/** Papierkorn als Kachel: helle Sprenkel sieht man auf Farbe, dunkle auf Papier */
export function korn() {
  const c = lw(420, 420, (y) => {
    for (let i = 0; i < 2600; i++) {
      const d = i % 3 === 0;
      y.fillStyle = d ? `rgba(92,58,30,${0.05 + rnd(i) * 0.12})` : `rgba(246,232,196,${0.1 + rnd(i) * 0.42})`;
      const g = rnd(i + 0.5) > 0.965 ? 2.2 : 0.6 + rnd(i + 11) * 0.7;
      y.fillRect(rnd(i + 3) * 420, rnd(i * 1.7 + 9) * 420, g, g * (0.6 + rnd(i + 5)));
    }
  });
  document.documentElement.style.setProperty('--korn', `url(${c.toDataURL()})`);
}

export function konfetti(x: X, t: number, fs: string[], n = 120, dx = 0) {
  if (t <= 0 || t > 7) return;
  for (let i = 0; i < n; i++) {
    const u = t - rnd(i + 5) * 0.35;
    if (u < 0) continue;
    const q = i % 2 ? 1 : -1, f = 1 - Math.exp(-u * 2.3);
    const px = 960 + q * (1010 + dx - f * (80 + rnd(i) * rnd(i + 9) * (1150 + dx))) + Math.sin(u * 3 + i) * 18;
    const py = 900 - f * (330 + rnd(i + 2) * 640) + Math.max(0, u - 0.35) * (150 + rnd(i + 4) * 190);
    if (py > 1200) continue;
    x.save();
    x.translate(px, py);
    x.rotate(i + u * (2 + rnd(i) * 4));
    x.scale(1, Math.cos(u * (4 + rnd(i + 1) * 6) + i));
    x.fillStyle = fs[i % fs.length]!;
    // Papierschnipsel und kleine Platten
    if (i % 4) x.fillRect(-9, -13, 18, 26);
    else { x.beginPath(); x.arc(0, 0, 15, 0, 2 * PI); x.arc(0, 0, 4, 0, 2 * PI, true); x.fill(); }
    x.restore();
  }
}
