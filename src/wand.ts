import type { Stand } from '../shared/typen';
import { REGELN } from '../shared/typen';
import { aufgedeckt, leistenMasse, phasenZeit } from './bilanz';
import { PI, aus, br, fa, feder, fleck, fm, kegel, kl, konfetti, lw, mi, pass, rnd, st, t3, txt } from './malen';

type X = CanvasRenderingContext2D;
export const LICHT = '#9670ff', TIEF = '#34108c', GOLD = '#ffb01a', GOLDHELL = '#ffcf5a', GRUEN = '#1fdba0', ROT = '#ff3b2a';

export interface Bild {
  stand: Stand;
  empfangen: number;
  analyse: AnalyserNode | null;
  /** Musik lädt länger als üblich */
  laedt: boolean;
}

/* ---------- Die Plattenbrille ---------- */
const MX = 960, MY = 372, AB = 205, R = 152;

/** Umriss der Hornbrille um (0,0), auch als SVG-Pfad für die Handys */
const HALB = 'C-20 -100 -35 -140 -80 -152 C-150 -194 -300 -196 -400 -186 Q-430 -182 -424 -150 C-412 -110 -384 -80 -381 0 C-378 105 -300 176 -205 176 C-110 176 -40 110 -34 10 C-30 -30 -20 -48 0 -48';
const HALB_ZURUECK = 'C20 -48 30 -30 34 10 C40 110 110 176 205 176 C300 176 378 105 381 0 C384 -80 412 -110 424 -150 Q430 -182 400 -186 C300 -196 150 -194 80 -152 C35 -140 20 -100 0 -92';
const loch = (cx: number) => `M${cx - R} 0 a${R} ${R} 0 1 0 ${2 * R} 0 a${R} ${R} 0 1 0 ${-2 * R} 0Z`;
export const BRILLE = `M0 -92 ${HALB} ${HALB_ZURUECK}Z ${loch(-AB)} ${loch(AB)}`;

const platteT: Record<string, HTMLCanvasElement> = {};
const platte = (f: string, seite: string) =>
  (platteT[f + seite] ??= lw(2 * R, 2 * R, (y) => {
    y.translate(R, R);
    y.beginPath(); y.arc(0, 0, R, 0, 2 * PI);
    const g = y.createRadialGradient(0, 0, 40, 0, 0, R);
    g.addColorStop(0, '#1b1a26'); g.addColorStop(1, '#08080e');
    y.fillStyle = g; y.fill();
    for (let r = 66; r < R - 3; r += 3) {
      y.beginPath(); y.arc(0, 0, r, 0, 2 * PI);
      y.strokeStyle = fa(r % 21 < 3 ? '#000000' : '#ffffff', r % 21 < 3 ? 0.9 : 0.05 + 0.05 * rnd(r));
      y.lineWidth = r % 21 < 3 ? 2.5 : 1;
      y.stroke();
    }
    const l = y.createLinearGradient(0, -58, 0, 58);
    l.addColorStop(0, fm(f, '#ffffff', 0.25)); l.addColorStop(1, fm(f, '#000000', 0.45));
    y.beginPath(); y.arc(0, 0, 58, 0, 2 * PI); y.fillStyle = l; y.fill();
    y.strokeStyle = fa('#ffffff', 0.5); y.lineWidth = 2; y.beginPath(); y.arc(0, 0, 51, 0, 2 * PI); y.stroke();
    txt(y, 'Hipster', 0, -26, 17);
    txt(y, 'Seite ' + seite, 0, 28, 12, { al: 0.85 });
    y.beginPath(); y.arc(0, 0, 7, 0, 2 * PI); y.fillStyle = '#04040c'; y.fill();
  }));

let glanzT: HTMLCanvasElement | null = null;
/** Lichtreflex auf den Rillen: steht still, während die Platte sich dreht */
const glanz = () =>
  (glanzT ??= lw(2 * R, 2 * R, (y) => {
    const g = y.createConicGradient(-0.9, R, R);
    for (const [a, al] of [[0, 0], [0.08, 0.34], [0.16, 0], [0.5, 0], [0.58, 0.22], [0.66, 0], [1, 0]] as const) g.addColorStop(a, `rgba(255,255,255,${al})`);
    y.fillStyle = g;
    y.beginPath(); y.arc(R, R, R - 3, 0, 2 * PI); y.arc(R, R, 60, 0, 2 * PI, true); y.fill();
  }));

const rahmenT: Record<string, HTMLCanvasElement> = {};
const rahmen = (f: string) =>
  (rahmenT[f] ??= lw(1000, 520, (y) => {
    y.translate(500, 260);
    const p = new Path2D(BRILLE);
    // Bügel, die nach hinten weglaufen
    for (const q of [-1, 1]) {
      y.beginPath(); y.moveTo(q * 416, -178); y.lineTo(q * 470, -150); y.lineTo(q * 466, -112); y.lineTo(q * 404, -118); y.closePath();
      y.fillStyle = '#0a0913'; y.fill(); y.strokeStyle = fa(f, 0.7); y.lineWidth = 3; y.stroke();
    }
    y.save(); y.shadowColor = f; y.shadowBlur = 46; y.fillStyle = '#0c0a18'; y.fill(p, 'evenodd'); y.fill(p, 'evenodd'); y.restore();
    // Tiefe nach unten
    y.save(); y.translate(0, 9); y.fillStyle = fm(f, '#000000', 0.72); y.fill(p, 'evenodd'); y.restore();
    const g = y.createLinearGradient(0, -196, 0, 176);
    g.addColorStop(0, fm(f, '#0a0913', 0.45)); g.addColorStop(0.18, '#17142a'); g.addColorStop(0.6, '#0b0a14'); g.addColorStop(1, fm(f, '#0a0913', 0.75));
    y.fillStyle = g; y.fill(p, 'evenodd');
    y.save(); y.clip(p, 'evenodd');
    y.strokeStyle = fa(fm(f, '#ffffff', 0.55), 1); y.lineWidth = 6; y.stroke(p);
    y.globalAlpha = 0.85;
    const h = y.createLinearGradient(0, -190, 0, -140);
    h.addColorStop(0, 'rgba(255,255,255,.55)'); h.addColorStop(1, 'rgba(255,255,255,0)');
    y.fillStyle = h;
    for (const q of [-1, 1]) { y.beginPath(); y.ellipse(q * 260, -174, 130, 11, q * -0.02, 0, 2 * PI); y.fill(); }
    y.restore();
    // Nieten an den Ecken
    for (const q of [-1, 1]) for (const k of [0, 1]) { y.beginPath(); y.arc(q * (396 - k * 20), -160 + k * 3, 5, 0, 2 * PI); y.fillStyle = '#e8eaf2'; y.fill(); }
  }));

/* ---------- Bewegungszustand ---------- */
const merk: Record<string, { w: unknown; t: number }> = {};
/** Sekunden, seit wert sich geändert hat */
const seit = (t: number, name: string, wert: unknown) => {
  const m = merk[name];
  if (!m || m.w !== wert) merk[name] = { w: wert, t: m ? t : t - 99 };
  return t - merk[name]!.t;
};

export function starteWand(leinwand: HTMLCanvasElement, lies: () => Bild | null) {
  const x = leinwand.getContext('2d')!;
  const ruhig = matchMedia('(prefers-reduced-motion: reduce)');
  const daten = new Uint8Array(64);
  const pegel = new Float32Array(48);
  let bild = 0, letzt = performance.now() / 1000, winkel = 0, tempo = 0, zuletzt = 0;
  let licht = { alt: LICHT, neu: LICHT, t: -99 };

  const male = () => {
    bild = requestAnimationFrame(male);
    const b = lies();
    if (!b) return;
    const t = performance.now() / 1000;
    if (ruhig.matches && t - zuletzt < 0.1) return;
    zuletzt = t;
    const dt = Math.min(0.05, t - letzt);
    letzt = t;
    const { stand } = b, still = ruhig.matches;
    const s = Math.min(innerWidth / 1920, innerHeight / 1080), q = kl(s * devicePixelRatio, 0.5, 1);
    const vw = innerWidth / s, vh = innerHeight / s, W = Math.round(vw * q), H = Math.round(vh * q);
    if (leinwand.width !== W || leinwand.height !== H) { leinwand.width = W; leinwand.height = H; }
    const dx = (vw - 1920) / 2, dy = (vh - 1080) / 2;

    const auf = stand.phase === 'AUFLOESUNG' ? stand.aufloesung : null;
    const u = auf ? phasenZeit(stand, b.empfangen) / 1000 : 0; // Sekunden seit Beginn der Auflösung
    const offen = !!auf && aufgedeckt(stand, b.empfangen);
    const v = u - REGELN.spannungMs / 1000; // Sekunden seit dem Urteil
    const aktiv = stand.spieler.find((p) => p.id === stand.aktiv);
    const farbeVon = (id: string | null | undefined) => stand.spieler.find((p) => p.id === id)?.farbe;
    const ende = stand.phase === 'ENDE';

    /* Licht: bei Einspruch in der Farbe dessen, der gedrückt hat, bei Punkt in der Farbe des Gewinners */
    const letzter = stand.phase === 'EINSPRUCH' ? stand.einsprueche.at(-1) : undefined;
    const sE = seit(t, 'einspruch', letzter ? stand.nr + letzter.spieler : '');
    const sEnde = seit(t, 'ende', ende);
    const ziel = ende ? GOLD : letzter && sE < 1.6 ? farbeVon(letzter.spieler)! : offen && v < 3 ? (farbeVon(auf.gewinner) ?? LICHT) : LICHT;
    if (ziel !== licht.neu) licht = { alt: licht.neu, neu: ziel, t };
    const um = st(0, letzter && sE < 1.6 ? 0.15 : 0.45, t - licht.t);

    /* Musik */
    const steht = !!stand.pause;
    if (b.analyse && !steht) b.analyse.getByteFrequencyData(daten); else daten.fill(0);
    let bass = 0;
    for (let i = 0; i < pegel.length; i++) {
      const w = (daten[1 + Math.round(i * 0.95)] ?? 0) / 255;
      pegel[i] = mi(pegel[i]!, w, w > pegel[i]! ? 0.5 : 0.14);
      if (i < 5) bass += pegel[i]! / 5;
    }
    const zielTempo = still ? 0 : steht ? 0 : auf && u < 2.6 ? 15 : 3.5;
    tempo += (zielTempo - tempo) * kl(dt * (auf ? 3 : 1.6));
    winkel += tempo * dt;

    const schlag = still ? 0 : Math.max(
      letzter && sE < 0.8 ? Math.exp(-sE * 7) : 0,
      ...(auf ? [1.42, 1.82, 2.6].map((z) => (u > z && u < z + 0.8 ? Math.exp(-(u - z) * 8) : 0)) : []),
    );

    x.setTransform(q, 0, 0, q, 0, 0);
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
    x.fillStyle = '#04040c';
    x.fillRect(0, 0, vw, vh);
    x.translate(dx + Math.sin(t * 91) * schlag * 9, dy + Math.sin(t * 113) * schlag * 9);

    const dunkel = auf ? mi(1, 0.3, st(0, 0.4, u)) * (u < 1.42 ? 1 : 0) + (u >= 1.42 ? mi(0.55, auf.gewinner ? 1 : 0.35, st(2.6, 2.9, u)) : 0) : 1;
    kulisse(x, t, licht.alt, (1 - um) * dunkel, still, dx, dy);
    kulisse(x, t, licht.neu, um * dunkel, still, dx, dy);

    /* Pegelsäulen am Boden */
    x.save();
    x.globalCompositeOperation = 'lighter';
    const nS = 48, bS = vw / nS;
    for (let i = 0; i < nS; i++) {
      const w = pegel[Math.round(Math.abs(i - (nS - 1) / 2) * 1.8)] ?? 0;
      for (let k = 0; k < Math.round(w * 13); k++) {
        x.fillStyle = fa(licht.neu, 0.2 - k * 0.012);
        x.fillRect(-dx + i * bS + 4, 1080 + dy - 26 - k * 24, bS - 8, 16);
      }
    }
    x.restore();

    /* Brille */
    const rand = ende ? GOLD : licht.neu;
    fleck(x, MX, MY, 640, rand, (0.34 + bass * 0.4) * dunkel, 420);
    for (const seite of [-1, 1] as const) {
      const cx = MX + seite * AB;
      // Strahlen im Takt
      x.save();
      x.globalCompositeOperation = 'lighter';
      x.translate(cx, MY);
      x.lineCap = 'round';
      for (let i = 0; i < 40; i++) {
        const a = (seite < 0 ? PI : 0) + seite * mi(-1.9, 1.9, i / 39);
        const w = pegel[Math.abs(i - 20) + 2] ?? 0, l = 8 + w * 130;
        x.strokeStyle = fa(fm(rand, '#ffffff', 0.25), 0.25 + w * 0.6);
        x.lineWidth = 7;
        x.beginPath(); x.moveTo(Math.cos(a) * 186, Math.sin(a) * 186); x.lineTo(Math.cos(a) * (186 + l), Math.sin(a) * (186 + l)); x.stroke();
      }
      x.restore();
      x.save();
      x.translate(cx, MY);
      x.rotate(winkel);
      x.drawImage(platte(ende ? GOLD : aktiv && stand.phase !== 'LOBBY' ? aktiv.farbe : LICHT, seite < 0 ? 'A' : 'B'), -R, -R);
      x.restore();
      x.drawImage(glanz(), cx - R, MY - R);
    }
    // Was in den Gläsern steht
    const glas = (text: [string, string], h: number, o: Parameters<typeof t3>[5], k: [number, number] = [1, 1], al: [number, number] = [1, 1]) => {
      for (const i of [0, 1] as const) {
        const cx = MX + (i ? AB : -AB);
        x.save();
        x.fillStyle = `rgba(4,4,12,${0.66 * al[i]})`;
        x.beginPath(); x.arc(cx, MY, R, 0, 2 * PI); x.fill();
        x.restore();
        t3(x, text[i], cx, MY, pass(text[i], h, 236), { vy: 520, ...o, k: k[i], al: al[i] });
      }
    };
    x.drawImage(rahmen(rand), MX - 500, MY - 260);
    if (stand.phase === 'LOBBY') glas([stand.code.slice(0, 2), stand.code.slice(2)], 178, { u: LICHT });
    if (ende) {
      const n = Math.max(...stand.spieler.filter((p) => stand.sieger.includes(p.id)).map((p) => p.karten.length), 0);
      glas([String(n), n === 1 ? 'Karte' : 'Karten'], 186, { o: '#fffdf2', u: '#ffab2e' });
    }
    if (auf) {
      const jahr = String(auf.karte.jahr);
      const wucht = (a: number) => (still ? (u > a ? 1 : 0) : u < a ? 0 : mi(2.7, 1, aus(a, a + 0.3, u)));
      const da = (a: number) => st(a, a + 0.12, u);
      glas([jahr.slice(0, 2), jahr.slice(2)], 204, { o: '#fffdf2', u: '#ffab2e' }, [wucht(1.3), wucht(1.7)], [da(1.3), da(1.7)]);
      for (const [z, i] of [[1.42, -1], [1.82, 1]] as const) if (u > z && u < z + 1) fleck(x, MX + i * AB, MY, 420, '#ffe9b0', Math.exp(-(u - z) * 6));
      if (u < 1.3) t3(x, 'Das Jahr ist …', MX, 660, 92, { u: LICHT, vy: 400, al: st(0.15, 0.4, u) });
    }

    if (stand.phase === 'LOBBY') t3(x, 'Hipster', MX, 78, 96, { u: LICHT, vy: 400 });

    /* Mitte: Ansage, Titel in Gold, Sieger */
    const zeile = (s: string, y: number, h: number, breit: number, gold: boolean, al = 1, k = 1) => {
      h = pass(s, h, breit);
      // Breite Zeilen bekommen weniger Tiefe zur Seite, sonst verschmieren die äußeren Buchstaben
      t3(x, s, MX, y, h, { ...(gold ? { o: '#fffdf2', u: '#ffab2e' } : { u: LICHT }), vy: -400, tief: Math.min(0.018, 26 / br(s, h)), al, k });
    };
    const rein = (a: number) => (still ? 1 : mi(1.7, 1, aus(a, a + 0.35, u)));
    if (stand.phase === 'PLATZIEREN') zeile('Wohin gehört der Song?', 662, 62, 1300, false);
    if (stand.phase === 'EINSPRUCH') zeile(stand.luecke === null ? 'Nichts gelegt!' : 'Liegt das richtig?', 654, 62, 1300, false);
    if (stand.phase === 'HOEREN' && stand.uebersprungen) {
      const w = stand.uebersprungen, titel = `Das war: ${w.titel}`, wer = `${w.interpret}, ${w.jahr}`;
      txt(x, titel, MX, 640, pass(titel, 46, 1700), { gl: 18, gf: LICHT });
      txt(x, wer, MX, 710, pass(wer, 40, 1500), { gl: 18, gf: LICHT, f: '#d9d0ff' });
    }
    if (auf && u > 2.1) {
      zeile(auf.karte.titel, 636, 66, 1500, true, st(2.1, 2.25, u), rein(2.1));
      txt(x, auf.karte.interpret, MX, 700, pass(auf.karte.interpret, 38, 1300), { gl: 18, gf: '#ffb01a', al: st(2.2, 2.4, u) });
    }
    if (ende) {
      const s = stand.spieler.filter((p) => stand.sieger.includes(p.id)).map((p) => p.name);
      zeile(`${s.join(' & ')} ${s.length > 1 ? 'gewinnen' : 'gewinnt'}!`, 672, 130, 1720, true, 1, still ? 1 : feder(0, 0.5, sEnde));
    }

    /* Zeitleiste: Neonschiene, Lichtkegel auf die gelegte Karte */
    const karten = auf ? auf.zeitleiste.length : (aktiv?.karten.length ?? 0);
    const luecke = auf ? auf.luecke : stand.luecke;
    if (stand.phase !== 'LOBBY' && !ende) {
      fleck(x, 960, 890, 1200, licht.neu, 0.16 * dunkel, 170);
      x.save();
      x.globalCompositeOperation = 'lighter';
      for (const [w, a] of [[26, 0.1], [12, 0.22], [4, 0.9]] as const) { x.fillStyle = fa(fm(licht.neu, '#ffffff', w === 4 ? 0.5 : 0), a * dunkel); x.fillRect(40, 892 - w / 2, 1840, w); }
      x.restore();
      if (luecke !== null && karten) {
        const m = leistenMasse(karten, luecke), f = offen ? (auf.richtig ? GRUEN : ROT) : '#fff4e0';
        kegel(x, m.gelegt + m.w / 2, 560, 0, 470, m.w * 0.9, f, auf ? 0.3 : 0.55);
        fleck(x, m.gelegt + m.w / 2, 895, m.w * 1.3, f, 0.5, 170);
      }
    }

    if (offen && auf.gewinner && !still) konfetti(x, v, [farbeVon(auf.gewinner)!, '#ffffff', GOLDHELL], 120, dx);
    if (ende && !still) konfetti(x, sEnde % 9, [farbeVon(stand.sieger[0]) ?? GOLD, '#ffffff', GOLDHELL], 140, dx);

    /* Links: wer ist dran, Einspruch, Urteil */
    const links = (kopf: string, unten: string, f: string, u0: number) => {
      const k = still ? 1 : feder(0, 0.42, u0);
      t3(x, kopf, 256, 318, pass(kopf, 118, 410), { u: f, k, vx: 760 });
      txt(x, unten, 256, 432, pass(unten, 54, 420), { gl: 22, gf: f, al: st(0.12, 0.35, u0) });
    };
    if (aktiv && (stand.phase === 'HOEREN' || stand.phase === 'PLATZIEREN')) links(aktiv.name, aktiv.karten.length === stand.ziel - 1 ? 'hat Matchball!' : 'ist dran', aktiv.farbe, seit(t, 'dran', stand.nr));
    if (stand.phase === 'EINSPRUCH') {
      const wer = letzter && stand.spieler.find((p) => p.id === letzter.spieler);
      if (wer) links(wer.name, 'erhebt Einspruch!', wer.farbe, sE);
      else links('Einspruch?', aktiv ? `gegen ${aktiv.name}` : '', '#b9a2ff', seit(t, 'frage', stand.nr));
    }
    if (offen) {
      const gew = stand.spieler.find((p) => p.id === auf.gewinner);
      const kopf = auf.richtig ? 'Richtig!' : gew ? 'Geschnappt!' : auf.luecke === null ? 'Zeit um!' : 'Falsch!';
      links(kopf, gew ? `Karte für ${gew.name}` : 'Karte fliegt raus', gew ? GRUEN : ROT, v);
    }

    /* Rechts: Uhr oder kurze Ansage */
    if (stand.phase === 'HOEREN') {
      const p = still ? 1 : 1 + bass * 0.12;
      t3(x, b.laedt ? 'Song lädt' : 'Hört hin!', 1664, 356, 92, { u: LICHT, k: p, vx: 1160 });
    } else if ((stand.phase === 'PLATZIEREN' || stand.phase === 'EINSPRUCH') && stand.restMs !== null && stand.dauerMs) {
      const rest = Math.max(0, stand.dauerMs - phasenZeit(stand, b.empfangen)), sek = Math.ceil(rest / 1000);
      uhr(x, 1664, 356, rest / stand.dauerMs, sek, sek <= (stand.phase === 'EINSPRUCH' ? 3 : 5), still ? 1 : 1 - ((rest / 1000) % 1 || 1));
    }

    if (schlag > 0.02) {
      x.globalCompositeOperation = 'lighter';
      x.fillStyle = fa(licht.neu, Math.min(0.5, schlag * 0.35));
      x.fillRect(-dx - 20, -dy - 20, vw + 40, vh + 40);
    }
  };
  male();
  return () => cancelAnimationFrame(bild);
}

/** Raum aus Licht: Schein, schwenkende Kegel, Staub */
function kulisse(x: X, t: number, f: string, al: number, still: boolean, dx: number, dy: number) {
  if (al <= 0.01) return;
  const z = still ? 0 : t;
  fleck(x, 960, 330, 1500, f, 0.42 * al, 760);
  fleck(x, 960, 1120 + dy, 1500, fm(f, TIEF, 0.35), 0.75 * al, 330);
  for (let i = 0; i < 6; i++) {
    const q = i % 2 ? 1 : -1;
    kegel(x, 960 + q * (640 + (i >> 1) * 170 + dx * 0.6), -60 - dy, -q * (0.12 + 0.15 * Math.sin(z * 0.5 + i * 1.9)), 1080 + dy, 130, i % 3 ? f : '#fff4e0', 0.3 * al);
  }
  for (let i = 0; i < 46; i++) {
    const a = (rnd(i) + z * 0.006 * (0.5 + rnd(i + 7))) % 1;
    fleck(x, -dx + rnd(i + 20) * (1920 + 2 * dx) + Math.sin(z * 0.3 + i) * 30, 1080 + dy - a * (1100 + 2 * dy), 3 + rnd(i + 3) * 7, i % 4 ? f : '#ffffff', al * 0.7 * Math.sin(a * PI));
  }
}

/** Uhr: Der Ring brennt ab, die Zahl steht plastisch darin */
function uhr(x: X, cx: number, cy: number, anteil: number, sek: number, knapp: boolean, takt: number) {
  const f = knapp ? ROT : LICHT, r = 148, a0 = -PI / 2, a1 = a0 + 2 * PI * kl(anteil);
  x.save();
  x.lineCap = 'round';
  x.strokeStyle = 'rgba(4,5,12,.86)'; x.lineWidth = 22;
  x.beginPath(); x.arc(cx, cy, r, 0, 2 * PI); x.stroke();
  x.globalCompositeOperation = 'lighter';
  for (const [w, a] of [[46, 0.14], [26, 0.3], [10, 1]] as const) {
    x.lineWidth = w; x.globalAlpha = a; x.strokeStyle = w === 10 ? fm(f, '#ffffff', 0.55) : f;
    x.beginPath(); x.arc(cx, cy, r, a0, a1); x.stroke();
  }
  x.restore();
  fleck(x, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, 70, '#ffffff', 0.9);
  const s = String(sek);
  t3(x, s, cx, cy, Math.min(150, (150 * 210) / br(s, 150)), { u: f, k: knapp ? 1 + 0.14 * Math.exp(-takt * 5) : 1, vx: cx - 260 });
}
