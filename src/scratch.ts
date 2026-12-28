/** Beginnt die Hörprobe von vorn, dreht jemand die Platte zurück: Der Song selbst läuft kurz rückwärts, wird einmal hin und her gerieben und läuft wieder an.
 *  Ton (ton.ts) und Platten in der Brille (wand.ts) folgen derselben Kurve. */
export const SCRATCH = 1.15;
/** So lange vor dem Ende des Songs geht es los */
export const VORLAUF = 0.12;
/** Ab hier liegt die Nadel wieder am Anfang des Songs */
const VORN = 0.62;

const bogen = (u: number, a: number, b: number) => Math.sin((Math.PI * (u - a)) / (b - a));
/** Wie schnell sich die Platte dreht, 1 ist normal, darunter rückwärts */
export function scratchTempo(u: number) {
  if (u < 0 || u >= SCRATCH) return 1;
  if (u < 0.1) return 1 - u / 0.1;
  if (u < VORN) return -9 * bogen(u, 0.1, VORN);
  if (u < 0.76) return 4 * bogen(u, VORN, 0.76);
  if (u < 0.9) return -4 * bogen(u, 0.76, 0.9);
  const k = (u - 0.9) / (SCRATCH - 0.9);
  return k * k * (3 - 2 * k);
}

/** Die Tonspuren des Scratchs, eine je Kanal */
export function scratchTon(song: Float32Array[], rate: number): Float32Array<ArrayBuffer>[] {
  const n = Math.round(SCRATCH * rate), wechsel = Math.round(VORN * rate), lang = song[0]!.length;
  const ort = new Float64Array(n);
  let p = lang - VORLAUF * rate;
  for (let i = 0; i < wechsel; i++) { ort[i] = p; p += scratchTempo(i / rate); }
  // Von hinten gerechnet, damit der Song am Schluss genau dort weiterläuft, wo er dann ist
  p = (SCRATCH - VORLAUF) * rate;
  for (let i = n - 1; i >= wechsel; i--) { ort[i] = p; p -= scratchTempo(i / rate); }
  const wucht = (d: Float32Array, von = 0, bis = d.length) => { let s = 0; for (let i = von; i < bis; i++) s += d[i]! ** 2; return Math.sqrt(s / Math.max(1, bis - von)); };
  return song.map((d) => {
    const aus = new Float32Array(n);
    // Mittelwert über den überfahrenen Abschnitt, sonst klirrt es beim schnellen Drehen
    for (let i = 0; i < n; i++) {
      const v = Math.abs(scratchTempo(i / rate)), w = Math.max(1, Math.round(v)), o = ort[i]! - (w - 1) / 2, g = Math.floor(o), k = o - g;
      let s = 0;
      for (let j = 0; j < w; j++) s += (d[g + j] ?? 0) * (1 - k) + (d[g + j + 1] ?? 0) * k;
      aus[i] = (s / w) * Math.min(1, v * 1.3);
    }
    // Schnelles Drehen und leise ausklingende Songs machen den Scratch dünn. An den Rändern bleibt er so laut wie der Song.
    const mal = Math.min(4, Math.max(1, wucht(d) / (wucht(aus, Math.round(0.1 * rate), Math.round(0.9 * rate)) || 1)));
    // Dazu kratzt die Nadel in der Rille, je schneller, desto heller
    const kratz = wucht(d) * 1.4;
    let r = 0;
    for (let i = 0; i < n; i++) {
      const u = i / rate, k = Math.min(1, u / 0.1, (SCRATCH - u) / 0.25), v = Math.abs(scratchTempo(u));
      r += (Math.random() * 2 - 1 - r) * Math.min(0.8, 0.06 + v * 0.05);
      aus[i] = Math.max(-1, Math.min(1, aus[i]! * (1 + (mal - 1) * k) + r * kratz * k * Math.min(1, v / 4)));
    }
    return aus;
  });
}
