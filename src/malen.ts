/** Werkzeug zum Malen auf die Leinwand: 3D-Schrift, Licht, Konfetti. Gleiche Bildsprache wie die Gameshow. */
type X = CanvasRenderingContext2D;
export const PI = Math.PI;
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

export function txt(x: X, s: string, cx: number, cy: number, h: number, { f = '#ffffff', gl = 0, gf = f, al = 1 }: { f?: string; gl?: number; gf?: string; al?: number } = {}) {
  if (al <= 0) return;
  x.save();
  x.globalAlpha *= al;
  x.font = FO(h);
  x.textAlign = 'center';
  if (gl) { x.shadowBlur = gl; x.shadowColor = gf; }
  x.fillStyle = f;
  x.fillText(s.toUpperCase(), cx, cy + h / 2);
  x.restore();
}

const cache = new Map<string, HTMLCanvasElement>();
/** Buchstaben mit Tiefe, laufen auf den Fluchtpunkt zu. o/u = Verlauf vorne, se = Seite, ne = Schein */
export function t3(x: X, text: string, cx: number, cy: number, h: number, { o = '#ffffff', u = '#9670ff', se = fm(u, '#000000', 0.45), ne = u, tief = 0.075, vx = 960, vy = 600, k = 1, al = 1 }: { o?: string; u?: string; se?: string; ne?: string; tief?: number; vx?: number; vy?: number; k?: number; al?: number } = {}) {
  if (k <= 0 || al <= 0 || !text) return;
  const s = text.toUpperCase();
  const key = [s, cx | 0, cy | 0, h | 0, o, u, se, ne, tief, vx, vy].join();
  let c = cache.get(key);
  if (!c) {
    const P = 70 + h * 0.12, W = Math.ceil(br(s, h) + 2 * P), H = Math.ceil(h + 2 * P);
    c = lw(W, H, (y) => {
      y.translate(W / 2 - cx, H / 2 - cy);
      y.font = FO(h);
      y.textAlign = 'center';
      const n = Math.max(10, Math.round(h * tief * 0.9));
      const z = (k: number, f: () => void) => { const q = 1 - tief * k; y.save(); y.translate(vx, vy); y.scale(q, q); y.translate(-vx, -vy); f(); y.restore(); };
      z(1, () => { y.shadowColor = ne; y.shadowBlur = h * 0.2; y.fillStyle = ne; for (let i = 0; i < 2; i++) y.fillText(s, cx, cy + h / 2); });
      for (let i = n * 2; i > 0; i--) z(i / n / 2, () => { y.fillStyle = fm(se, '#000000', 0.05 + (0.6 * i) / n / 2); y.fillText(s, cx, cy + h / 2); });
      const g = y.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
      g.addColorStop(0, o); g.addColorStop(0.45, fm(o, u, 0.12)); g.addColorStop(1, u);
      y.fillStyle = g;
      y.fillText(s, cx, cy + h / 2);
      y.strokeStyle = '#ffffffb0';
      y.lineWidth = Math.max(1.2, h * 0.008);
      y.strokeText(s, cx, cy + h / 2);
    });
    cache.set(key, c);
    if (cache.size > 80) cache.delete(cache.keys().next().value!);
  }
  x.save();
  x.globalAlpha *= al;
  x.translate(cx, cy);
  x.scale(k, k);
  x.drawImage(c, -c.width / 2, -c.height / 2);
  x.restore();
}

const fleckT: Record<string, HTMLCanvasElement> = {};
export function fleck(x: X, cx: number, cy: number, r: number, f: string, al = 1, ry = r) {
  if (al <= 0) return;
  const c = (fleckT[f] ??= lw(128, 128, (y) => {
    const g = y.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, fa(f, 1)); g.addColorStop(0.25, fa(f, 0.5)); g.addColorStop(0.6, fa(f, 0.12)); g.addColorStop(1, fa(f, 0));
    y.fillStyle = g;
    y.fillRect(0, 0, 128, 128);
  }));
  x.save();
  x.globalCompositeOperation = 'lighter';
  x.globalAlpha = Math.min(1, al);
  x.drawImage(c, cx - r, cy - ry, 2 * r, 2 * ry);
  x.restore();
}

const kegelT: Record<string, HTMLCanvasElement> = {};
export function kegel(x: X, px: number, py: number, w: number, l: number, b: number, f: string, al: number) {
  const c = (kegelT[f] ??= lw(256, 512, (y) => {
    const d = y.createImageData(256, 512), [r, g, bl] = hx(f);
    for (let j = 0; j < 512; j++)
      for (let i = 0; i < 256; i++) {
        const q = Math.abs(i - 127.5) / (5 + (j / 512) * 122), o = (j * 256 + i) * 4;
        d.data[o] = r; d.data[o + 1] = g; d.data[o + 2] = bl;
        d.data[o + 3] = q < 1 ? 255 * Math.pow(1 - q * q, 1.6) * Math.pow(1 - j / 512, 1.15) : 0;
      }
    y.putImageData(d, 0, 0);
  }));
  x.save();
  x.globalCompositeOperation = 'lighter';
  x.globalAlpha = al;
  x.translate(px, py);
  x.rotate(w);
  x.drawImage(c, -b, 0, 2 * b, l);
  x.restore();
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
    x.fillRect(-8, -12, 16, 24);
    x.restore();
  }
}
