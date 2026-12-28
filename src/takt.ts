/** Zählt zur Musik mit: Sucht in den letzten Sekunden das Raster, auf dem die meisten Anschläge liegen, und klopft darauf weiter. */
const FEIN = 50; // Fächer je Sekunde
const LANG = 6 * FEIN;

/** Anschlagstärke eines kurzen Stücks Musik: Bass und Gesamtlautstärke, nach Gehör gestaucht */
export function lautheit(welle: Float32Array): [number, number] {
  const n = 960, ab = welle.length - n, breit = 160;
  let voll = 0, tief = 0, summe = 0;
  for (let i = 0; i < n; i++) {
    const v = welle[ab + i]!;
    voll += v * v;
    summe += v;
    if (i >= breit) summe -= welle[ab + i - breit]!;
    if (i >= breit) tief += (summe / breit) ** 2;
  }
  return [Math.log(1 + 60 * Math.sqrt(tief / (n - breit))), Math.log(1 + 12 * Math.sqrt(voll / n))];
}

export class Takt {
  private f = new Float32Array(LANG);
  private fach = -1;
  private start = -1;
  private vorher: [number, number] = [0, 0];
  private naechster = Infinity;
  private gesucht = 0;
  /** Sekunden je Schlag, 0: noch unbekannt */
  laenge = 0;

  /** Einmal je Bild aufrufen. true: Jetzt ist ein Schlag. */
  nimm(t: number, l: [number, number]): boolean {
    const fach = Math.floor(t * FEIN);
    if (this.fach < 0 || fach - this.fach > FEIN) { this.f.fill(0); this.start = t; this.laenge = 0; this.naechster = Infinity; this.vorher = l; this.fach = fach; }
    for (; this.fach < fach; this.fach++) this.f[(this.fach + 1) % LANG] = 0;
    this.f[fach % LANG]! += Math.max(0, l[0] - this.vorher[0]) + 0.5 * Math.max(0, l[1] - this.vorher[1]);
    this.vorher = l;
    if (t - this.gesucht > 0.5 && t - this.start > 2.5) { this.gesucht = t; this.suche(t); }
    if (t < this.naechster) return false;
    this.naechster += this.laenge * Math.max(1, Math.ceil((t - this.naechster) / this.laenge + 1e-6));
    return true;
  }

  private suche(t: number) {
    const n = Math.min(LANG, Math.floor((t - this.start) * FEIN)), g = new Float32Array(n);
    // g[0] ist das neueste Fach. Leicht verwischt, niemand spielt auf 20 Millisekunden genau.
    const roh = (i: number) => this.f[(((this.fach - i) % LANG) + LANG) % LANG]!;
    let mittel = 0;
    for (let i = 0; i < n; i++) mittel += (g[i] = 0.5 * roh(Math.max(0, i - 1)) + roh(i) + 0.5 * roh(i + 1)) / n;
    if (mittel < 1e-4) return;
    let best = 0, L = 0, P = 0;
    for (let l = 0.36 * FEIN; l <= 0.74 * FEIN; l += 0.125) {
      // Mittlere Tempi sind wahrscheinlicher, und ein gefundenes Tempo bleibt eher
      const s = l / FEIN, vorzug = Math.exp(-0.5 * (Math.log2(s / 0.5) / 0.9) ** 2) * (this.laenge && Math.abs(s - this.laenge) < 0.012 ? 1.12 : 1);
      for (let p = 0; p < l; p++) {
        let summe = 0, k = 0;
        for (let q = p; q < n - 1; q += l) { const i = Math.floor(q), r = q - i; summe += g[i]! * (1 - r) + g[i + 1]! * r; k++; }
        const wert = (summe / k - mittel) * vorzug;
        if (wert > best) { best = wert; L = l; P = p; }
      }
    }
    if (!L) return;
    this.laenge = L / FEIN;
    // Nächster Schlag auf dem Raster, aber nie zwei kurz hintereinander
    const alt = this.naechster - this.laenge;
    let neu = (this.fach - P + 0.5) / FEIN;
    while (neu <= t || (Number.isFinite(alt) && neu - alt < this.laenge * 0.5)) neu += this.laenge;
    this.naechster = neu;
  }
}
