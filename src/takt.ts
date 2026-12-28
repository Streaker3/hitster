/** Findet in einem ganzen Song einmal den Beat: Abstand der Schläge und Zeitpunkt des ersten, beides in Sekunden.
 *  Danach gilt dieses eine Raster bis zum Schluss, damit die Lichter gleichmäßig wechseln. */
export type Beat = { laenge: number; start: number };
const FEIN = 100; // Fächer je Sekunde

export function findeBeat(ton: Float32Array, rate: number): Beat | null {
  const breit = Math.round(rate / FEIN), n = Math.floor(ton.length / breit), weich = 1 - Math.exp((-2 * Math.PI * 150) / rate);
  if (n < 4 * FEIN) return null;
  // Anschläge: wo Bass und Gesamtlautstärke sprunghaft zunehmen, nach Gehör gestaucht
  const roh = new Float32Array(n);
  let tief = 0, altB = 0, altV = 0;
  for (let k = 0; k < n; k++) {
    let b = 0, v = 0;
    for (let i = k * breit; i < (k + 1) * breit; i++) { const w = ton[i]!; tief += (w - tief) * weich; b += tief * tief; v += w * w; }
    const B = Math.log(1 + 60 * Math.sqrt(b / breit)), V = Math.log(1 + 12 * Math.sqrt(v / breit));
    if (k) roh[k] = Math.max(0, B - altB) + 0.5 * Math.max(0, V - altV);
    altB = B; altV = V;
  }
  // Leicht verwischt, niemand spielt auf 10 Millisekunden genau
  const g = roh.map((_, k) => { let s = 0; for (let d = -3; d <= 3; d++) s += (roh[k + d] ?? 0) * (1 - Math.abs(d) / 4); return s; });
  const mittel = g.reduce((a, b) => a + b, 0) / n;
  if (mittel < 1e-4) return null;
  const wert = (l: number, p: number) => {
    let s = 0, z = 0;
    for (let q = p; q < n - 1; q += l) { const i = Math.floor(q); s += g[i]! + (g[i + 1]! - g[i]!) * (q - i); z++; }
    return s / z - mittel;
  };
  let best = 0, L = 0, P = 0;
  // Schritte so klein, dass das Raster auch nach 30 Sekunden noch sitzt. Mittlere Tempi sind wahrscheinlicher.
  for (let l = 0.36 * FEIN; l <= 0.75 * FEIN; l += 0.02) {
    const vorzug = Math.exp(-0.5 * (Math.log2(l / FEIN / 0.5) / 0.9) ** 2);
    for (let p = 0; p < l; p++) { const w = wert(l, p) * vorzug; if (w > best) { best = w; L = l; P = p; } }
  }
  if (!L) return null;
  // Um den Fund herum noch einmal feiner
  const [l0, p0] = [L, P];
  best = -Infinity;
  for (let l = l0 - 0.06; l <= l0 + 0.06; l += 0.004)
    for (let p = Math.max(0, p0 - 3); p <= p0 + 3; p += 0.25) { const w = wert(l, p); if (w > best) { best = w; L = l; P = p; } }
  // Ein Fach ist eine ganze Zahl von Messpunkten lang, also nicht immer genau 10 Millisekunden
  return { laenge: (L * breit) / rate, start: ((P + 0.5) * breit) / rate };
}
