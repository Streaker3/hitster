// Spielt die Soundeffekte ein: node songs/klaenge.mjs
// Eigene kleine Bläser- und Schlagzeugsätze, gespielt mit den echten Instrumentenaufnahmen, die GarageBand auf dem Mac mitbringt.
// Das Ergebnis liegt fertig in src/klang/, das Skript braucht nur, wer etwas ändern will (GarageBand und ffmpeg nötig).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const HZ = 44100;
const BLECH = '/Library/Application Support/GarageBand/Instrument Library/Sampler/Sampler Files/';
const TROMMEL = '/Library/Application Support/Logic/EXS Factory Samples/Drum Kit Designer Consolidated/Drum Kit Designer/Stereo/SoCal Kit ';
const ZIEL = path.join(import.meta.dirname, '../src/klang');

/* ---------- Aufnahmen ---------- */
const lager = new Map();
function lies(datei, ab = 0, dauer = 99) {
  const s = `${datei}|${ab}`;
  if (!lager.has(s)) {
    const b = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-ss', String(ab), '-i', datei, '-t', String(dauer), '-f', 'f32le', '-ac', '2', '-ar', String(HZ), '-'], { maxBuffer: 1 << 28 });
    lager.set(s, new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  return lager.get(s);
}
const TON = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
/** Nächste Aufnahme zu einer Note (MIDI) und um wie viele Halbtöne sie verstimmt werden muss */
function aufnahme(ordner, note) {
  let beste = null;
  for (const f of fs.readdirSync(BLECH + ordner)) {
    const m = /_([A-G]#?)(\d)\.wav$/.exec(f);
    if (!m) continue;
    const n = TON[m[1]] + 12 * (Number(m[2]) + 1), d = note - n;
    if (!beste || Math.abs(d) < Math.abs(beste.d)) beste = { d, datei: BLECH + ordner + '/' + f };
  }
  return beste;
}
const SATZ = {
  trp: ['Trumpets/Trumpets_stac_f1', 'Trumpets/Trumpets_nA_sus_f'],
  pos: ['Trombones/Trombones_stac_ff1', 'Trombones/Trombones_nA_sus_ff'],
  poslang: ['Trombones/Trombones_nA_sus_mf', 'Trombones/Trombones_nA_sus_mf'],
  tuba: ['Tuba Solo/Tuba_stac_ff1', 'Tuba Solo/Tuba-L_nA_sus_mf'],
};

/* ---------- Mischen ---------- */
let zufall = 7;
const rnd = () => ((zufall = (zufall * 16807) % 2147483647) / 2147483647);
const leer = (s) => ({ l: new Float32Array(Math.ceil(s * HZ)), r: new Float32Array(Math.ceil(s * HZ)) });
/** Legt eine Aufnahme in die Mischung. tempo(t) ist die Abspielgeschwindigkeit, laut(t) die Lautstärke zur Zeit t. */
function lege(m, probe, t, { tempo = () => 1, laut = () => 1, dauer = 9, seite = 0, ab = 0 }) {
  const i0 = Math.round(t * HZ), n = probe.length / 2;
  const gl = Math.cos(((seite + 1) * Math.PI) / 4) * 1.41, gr = Math.sin(((seite + 1) * Math.PI) / 4) * 1.41;
  let p = ab * HZ;
  for (let i = 0; i < dauer * HZ && i0 + i < m.l.length; i++) {
    const k = Math.floor(p), f = p - k;
    if (k + 1 >= n || k < 0) break;
    const g = laut(i / HZ);
    if (i0 + i >= 0) {
      m.l[i0 + i] += (probe[2 * k] * (1 - f) + probe[2 * k + 2] * f) * g * gl;
      m.r[i0 + i] += (probe[2 * k + 1] * (1 - f) + probe[2 * k + 3] * f) * g * gr;
    }
    p += tempo(i / HZ);
  }
}
const rampe = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));

/** Bläserakkord. dauer 0: kurz gestoßen. fall: Am Schluss rutschen alle nach unten weg, wie in einer Funkband. */
function blaeser(m, t, stimmen, { dauer = 0, laut = 1, fall = false, schwellen = 0 } = {}) {
  for (const [wer, noten] of Object.entries(stimmen)) for (const [i, note] of noten.entries()) {
    const seite = wer === 'trp' ? 0.35 - i * 0.12 : wer === 'tuba' ? 0 : -0.35 + i * 0.12;
    const g = laut * (wer === 'trp' ? 0.62 : wer === 'tuba' ? 0.6 : 0.55) * (0.93 + rnd() * 0.14), spaeter = rnd() * 0.012, schief = (rnd() - 0.5) * 0.09;
    // Der gestoßene Ton gibt den Ansatz, der gehaltene liegt darunter
    const kurz = aufnahme(SATZ[wer][0], note);
    if (wer !== 'poslang') lege(m, lies(kurz.datei), t + spaeter, { ab: 0.018, laut: (x) => g * rampe(0, 0.004, x) * (dauer ? 1 - 0.5 * rampe(0.08, 0.2, x) : 1), tempo: () => 2 ** ((kurz.d + schief) / 12), seite });
    if (!dauer) continue;
    const lang = aufnahme(SATZ[wer][1], note), weg = fall ? 0.34 : 0.16;
    lege(m, lies(lang.datei, 0, 6), t + spaeter, {
      ab: wer === 'poslang' ? 0.05 : 0.09, dauer: dauer + weg, seite,
      laut: (x) => g * rampe(0, 0.03, x) * (1 - schwellen * (1 - rampe(0.1, dauer, x))) * (1 - rampe(dauer, dauer + weg, x)) ** 1.6,
      tempo: (x) => 2 ** ((lang.d + schief - (fall ? 9 * rampe(dauer - 0.02, dauer + weg, x) ** 1.4 : 0)) / 12),
    });
  }
}
const HIEB = { kick: [['Kick', 9.29], ['Kick', 15.44]], snare: [['Snare', 0], ['Snare', 3.11], ['Snare', 17.67], ['Snare', 39.79]], leise: [['Snare', 5.78], ['Snare', 9.14], ['Snare', 22.96], ['Snare', 32.76]], becken: [['Crash', 9.59], ['Crash', 0]], tom: [['Toms', 7.66], ['Toms', 11.54], ['Toms', 32.57]] };
let reih = 0;
function schlag(m, t, was, laut = 1, { dauer = 4, hoch = 0, seite = 0 } = {}) {
  const [k, ab] = HIEB[was][reih++ % HIEB[was].length];
  // In den Aufnahmen liegen die Schläge dicht hintereinander, der nächste darf nicht mit hinein
  dauer = Math.min(dauer, { kick: 0.58, snare: 0.58, leise: 0.6, tom: 0.9 }[was] ?? 4);
  lege(m, lies(`${TROMMEL}${k}_consolidated.caf`, ab, 6), t, { laut: (x) => laut * (1 - rampe(dauer * 0.6, dauer, x)), dauer, tempo: () => 2 ** (hoch / 12), seite });
}

/** Kleiner Saal: vier Kämme und zwei Allpässe je Seite */
function raum(m, anteil, nach = 0.78) {
  for (const [kanal, versatz] of [[m.l, 0], [m.r, 23]]) {
    const nass = new Float32Array(kanal.length);
    for (const d of [1557, 1617, 1491, 1422]) {
      const p = new Float32Array(d + versatz);
      let tief = 0;
      for (let i = 0, k = 0; i < kanal.length; i++, k = (k + 1) % p.length) { const y = p[k]; tief = y * 0.7 + tief * 0.3; p[k] = kanal[i] + tief * nach; nass[i] += y * 0.25; }
    }
    for (const d of [225, 556]) {
      const p = new Float32Array(d + versatz);
      for (let i = 0, k = 0; i < nass.length; i++, k = (k + 1) % p.length) { const y = p[k], e = nass[i] + y * 0.5; p[k] = e; nass[i] = y - e * 0.5; }
    }
    for (let i = 0; i < kanal.length; i++) kanal[i] += nass[i] * anteil;
  }
}
/** Bandfilter, dessen Mitte wandert: der Dämpfer vor der Posaune */
function wah(m, mitte, trocken, q = 1.7) {
  for (const k of [m.l, m.r]) {
    let tief = 0, band = 0;
    for (let i = 0; i < k.length; i++) {
      const f = 2 * Math.sin((Math.PI * mitte(i / HZ)) / HZ);
      tief += f * band;
      const hoch = k[i] - tief - band / q;
      band += f * hoch;
      k[i] = k[i] * trocken + band * 1.25;
    }
  }
}
const dazu = (m, n, t = 0, g = 1) => { const o = Math.round(t * HZ); for (let i = 0; i < n.l.length && i + o < m.l.length; i++) { m.l[i + o] += n.l[i] * g; m.r[i + o] += n.r[i] * g; } };

/** Echtes Kratzen: ein Bläserschlag auf Platte, von Hand vor und zurück geschoben */
function kratzer(m, t, bewegung, laut) {
  const q = leer(1.2);
  blaeser(q, 0.02, { pos: [58, 64], trp: [70, 76] }, { dauer: 0.7 });
  schlag(q, 0.02, 'snare', 0.8);
  const probe = new Float32Array(q.l.length * 2);
  q.l.forEach((v, i) => { probe[2 * i] = v; probe[2 * i + 1] = q.r[i]; });
  let start = t;
  for (const [von, bis, d] of bewegung) {
    const weg = bis - von;
    lege(m, probe, start, { ab: von, dauer: d, tempo: (x) => (weg / d) * (Math.PI / 2) * Math.sin((Math.PI * x) / d), laut: (x) => laut * Math.min(1, 6 * Math.sin((Math.PI * x) / d)) });
    start += d;
  }
}

/* ---------- Die Sätze, Tonart F ---------- */
const C7 = { tuba: [36], pos: [48, 58, 64], trp: [70, 72, 76] }, DES7 = { tuba: [37], pos: [49, 59, 65], trp: [71, 73, 77] };
const F = { tuba: [41], pos: [53, 57, 62], trp: [69, 72, 77] }, B = { tuba: [34], pos: [50, 58, 65], trp: [70, 74, 77] };
const HOCH = { tuba: [29], pos: [53, 57, 60], trp: [72, 77, 81] };
const STUECKE = {
  /** Snarewirbel, der auf das Jahr zuläuft */
  wirbel: [1.6, (m) => {
    for (let t = 0, i = 0; t < 1.39; i++) { const s = t / 1.4; schlag(m, t, 'leise', (0.05 + 0.5 * s ** 1.8) * (i % 2 ? 0.8 : 1), { dauer: 0.22, hoch: (rnd() - 0.5) * 0.6, seite: i % 2 ? 0.12 : -0.12 }); t += 0.047 + rnd() * 0.008; }
    raum(m, 0.12);
  }],
  jahr1: [1.2, (m) => { blaeser(m, 0, C7, { laut: 0.9 }); schlag(m, 0.02, 'kick', 0.8); schlag(m, 0.02, 'tom', 0.4); raum(m, 0.2); }],
  jahr2: [2, (m) => { blaeser(m, 0, DES7, { dauer: 0.26 }); schlag(m, 0.02, 'kick', 0.9); schlag(m, 0.02, 'snare', 0.6); schlag(m, 0.02, 'becken', 0.3, { dauer: 1 }); raum(m, 0.2); }],
  richtig: [2.3, (m) => {
    blaeser(m, 0, C7, { laut: 0.8 }); schlag(m, 0.02, 'snare', 0.5);
    blaeser(m, 0.15, C7, { laut: 0.85 }); schlag(m, 0.17, 'snare', 0.6);
    blaeser(m, 0.3, HOCH, { dauer: 0.95, fall: true, schwellen: 0.25 }); schlag(m, 0.32, 'kick', 0.9); schlag(m, 0.32, 'becken', 0.45, { dauer: 1.8 });
    schlag(m, 0.62, 'snare', 0.5); schlag(m, 0.77, 'kick', 0.6); schlag(m, 0.92, 'snare', 0.55);
    raum(m, 0.2);
  }],
  geschnappt: [2.6, (m) => {
    kratzer(m, 0, [[0.05, 0.3, 0.1], [0.3, 0.08, 0.1], [0.08, 0.36, 0.13], [0.36, 0.1, 0.09]], 0.8);
    blaeser(m, 0.46, C7, { laut: 0.85 }); schlag(m, 0.48, 'snare', 0.6);
    blaeser(m, 0.61, HOCH, { dauer: 0.8, fall: true, schwellen: 0.2 }); schlag(m, 0.63, 'kick', 0.9); schlag(m, 0.63, 'becken', 0.45, { dauer: 1.7 });
    raum(m, 0.18);
  }],
  /** Posaune mit Dämpfer: wah, wah, wah, waaah */
  falsch: [2.7, (m) => {
    const noten = [[0, 58, 0.24], [0.33, 57, 0.24], [0.66, 56, 0.24], [0.99, 55, 1]];
    for (const [t, n, d] of noten) {
      const { datei, d: um } = aufnahme(SATZ.poslang[0], n), lang = d > 0.5;
      // Der letzte Ton leiert und sackt ab
      lege(m, lies(datei, 0, 6), t, { ab: 0.06, dauer: d + 0.12, laut: (x) => rampe(0, 0.03, x) * (1 - rampe(d, d + 0.12, x)), tempo: (x) => 2 ** ((um - (lang ? 1.6 * rampe(0.35, 1.1, x) ** 1.5 : 0) + (lang ? 0.32 * rampe(0.1, 0.4, x) * Math.sin(x * 34) : 0)) / 12) });
    }
    wah(m, (t) => { const n = noten.findLast(([ab]) => t >= ab), x = (t - n[0]) / n[2]; return n[2] > 0.5 ? 520 + 900 * Math.abs(Math.sin((t - n[0]) * 8.5)) * (1 - 0.6 * rampe(0, 1, x)) : 430 + 1050 * Math.sin(Math.PI * Math.min(1, x)); }, 0.35);
    const tuba = leer(2.7);
    blaeser(tuba, 0.99, { tuba: [31] }, { dauer: 0.7, laut: 0.9 }); schlag(tuba, 1.01, 'kick', 0.5);
    dazu(m, tuba);
    raum(m, 0.18);
  }],
  einspruch: [1.6, (m) => {
    kratzer(m, 0, [[0.04, 0.34, 0.09], [0.34, 0.06, 0.12]], 0.85);
    blaeser(m, 0.23, { tuba: [36], pos: [48, 54, 60], trp: [66, 69, 72] }, { dauer: 0.3 }); schlag(m, 0.25, 'kick', 0.9); schlag(m, 0.25, 'snare', 0.7);
    raum(m, 0.2);
  }],
  /** Die geschnappte Karte kommt beim Namen an */
  ankunft: [1, (m) => { blaeser(m, 0, { trp: [77, 81] }, { laut: 0.7 }); schlag(m, 0.01, 'tom', 0.5); schlag(m, 0.01, 'becken', 0.18, { dauer: 0.7 }); raum(m, 0.22); }],
  sieg: [4.6, (m) => {
    for (const [t, l] of [[0, 0.8], [0.16, 0.7], [0.32, 0.85]]) { blaeser(m, t, C7, { laut: l }); schlag(m, t + 0.02, 'snare', l * 0.7); }
    blaeser(m, 0.48, F, { dauer: 0.34 }); schlag(m, 0.5, 'kick', 0.9); schlag(m, 0.5, 'becken', 0.4, { dauer: 1.4 });
    schlag(m, 0.74, 'snare', 0.55);
    blaeser(m, 0.96, B, { dauer: 0.16 }); schlag(m, 0.98, 'kick', 0.8);
    blaeser(m, 1.2, C7, { dauer: 0.16 }); schlag(m, 1.22, 'kick', 0.8);
    for (let i = 0; i < 6; i++) schlag(m, 1.26 + i * 0.04, i < 3 ? 'snare' : 'tom', 0.3 + i * 0.08, { hoch: i < 3 ? 0 : 5 - i, dauer: 0.5, seite: (i - 3) * 0.15 });
    blaeser(m, 1.52, HOCH, { dauer: 1.75, fall: true, schwellen: 0.45 }); schlag(m, 1.54, 'kick', 1); schlag(m, 1.54, 'becken', 0.6, { dauer: 2.9 }); schlag(m, 1.54, 'becken', 0.4, { dauer: 2.6 });
    // Schlagzeug wirbelt unter dem Schlussakkord und setzt den Punkt
    for (let t = 1.8, i = 0; t < 3.2; t += 0.115, i++) schlag(m, t, i % 4 === 3 ? 'snare' : 'tom', 0.22 + (t - 1.8) * 0.16, { hoch: [0, -2, -4, 0][i % 4], dauer: 0.6, seite: ((i % 4) - 1.5) * 0.2 });
    blaeser(m, 3.36, { tuba: [29], pos: [53, 57, 60], trp: [72, 77, 81] }, { laut: 1.05 }); schlag(m, 3.38, 'kick', 1); schlag(m, 3.38, 'snare', 0.7); schlag(m, 3.38, 'becken', 0.4, { dauer: 1.1 });
    raum(m, 0.24, 0.82);
  }],
};
/** Zielspitze je Stück */
const LAUT = { wirbel: 0.45, jahr1: 0.7, jahr2: 0.85, richtig: 0.85, geschnappt: 0.85, falsch: 0.7, einspruch: 0.8, ankunft: 0.55, sieg: 0.9 };

for (const [name, [dauer, spiele]] of Object.entries(STUECKE)) {
  const m = leer(dauer);
  spiele(m);
  let spitze = 0;
  // Sanft sättigen wie auf Band, dann auf die Zielspitze bringen und hinten ausblenden
  for (const k of [m.l, m.r]) for (let i = 0; i < k.length; i++) { k[i] = Math.tanh(k[i] * 1.1) * Math.min(1, (k.length - i) / (HZ * 0.15)); spitze = Math.max(spitze, Math.abs(k[i])); }
  const aus = Buffer.alloc(m.l.length * 8);
  for (let i = 0; i < m.l.length; i++) { aus.writeFloatLE((m.l[i] / spitze) * LAUT[name], i * 8); aus.writeFloatLE((m.r[i] / spitze) * LAUT[name], i * 8 + 4); }
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', String(HZ), '-i', 'pipe:0', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '128k', path.join(ZIEL, `${name}.mp3`)], { input: aus });
  console.log(name, dauer + ' s', 'Rohspitze', spitze.toFixed(2));
}
