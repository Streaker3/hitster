import type { Stand } from '../shared/typen';
import { scratchTempo } from './scratch';
import { REGELN } from '../shared/typen';
import { type Grund, EINSCHLAG, aufgedeckt, grundton, istDunkel, leistenMasse, pastell, phasenZeit } from './bilanz';
import { LILA, ORANGE, PAPIER, PI, SCHLECHT, SENF, TINTE, aus, br, druck, fa, feder, fm, hell, kl, konfetti, mi, pass, rnd, st, txt } from './malen';
import { machLichter } from './lichter';

type X = CanvasRenderingContext2D;

export interface Bild {
  stand: Stand;
  empfangen: number;
  analyse: AnalyserNode | null;
  /** Schläge des laufenden Songs bis jetzt */
  schlag: () => number | null;
  /** Sekunden seit Beginn des Scratchs */
  scratcht: () => number | null;
  /** Musik lädt länger als üblich */
  laedt: boolean;
}

/* ---------- Die Plattenbrille ---------- */
const MX = 960, MY = 412, AB = 205, R = 152;
/** Mitte der Sonne: Der Nasensteg der Brille liegt genau darauf */
const SY = MY - 70;
/** Oberkante des Regals, auf dem die Zeitleiste steht */
const REGAL = 990;

/** Umriss der Hornbrille um (0,0), auch als SVG-Pfad für die Handys */
const HALB = 'C-20 -100 -35 -140 -80 -152 C-150 -194 -300 -196 -400 -186 Q-430 -182 -424 -150 C-412 -110 -384 -80 -381 0 C-378 105 -300 176 -205 176 C-110 176 -40 110 -34 10 C-30 -30 -20 -48 0 -48';
const HALB_ZURUECK = 'C20 -48 30 -30 34 10 C40 110 110 176 205 176 C300 176 378 105 381 0 C384 -80 412 -110 424 -150 Q430 -182 400 -186 C300 -196 150 -194 80 -152 C35 -140 20 -100 0 -92';
const loch = (cx: number) => `M${cx - R} 0 a${R} ${R} 0 1 0 ${2 * R} 0 a${R} ${R} 0 1 0 ${-2 * R} 0Z`;
export const BRILLE = `M0 -92 ${HALB} ${HALB_ZURUECK}Z ${loch(-AB)} ${loch(AB)}`;

/* ---------- Bewegungszustand ---------- */
const merk: Record<string, { w: unknown; t: number }> = {};
/** Sekunden, seit wert sich geändert hat */
const seit = (t: number, name: string, wert: unknown) => {
  const m = merk[name];
  if (!m || m.w !== wert) merk[name] = { w: wert, t: m ? t : t - 99 };
  return t - merk[name]!.t;
};

/** Eine Platte im Glas. Die Rillen haben Lücken, damit man sieht, wie sie sich dreht. */
function platte(x: X, cx: number, cy: number, w: number, etikett: string, seite: string) {
  x.save();
  x.translate(cx, cy);
  x.fillStyle = PAPIER; x.beginPath(); x.arc(0, 0, R + 1, 0, 2 * PI); x.fill();
  x.fillStyle = TINTE; x.beginPath(); x.arc(0, 0, R - 13, 0, 2 * PI); x.fill();
  x.rotate(w);
  x.strokeStyle = PAPIER; x.lineWidth = 3;
  for (const [r, a, l] of [[118, 0, 2.3], [118, 2.7, 3.1], [100, 1, 4.4], [100, 5.8, 1.1], [82, 2, 3.3], [82, 5.7, 2]] as const) { x.beginPath(); x.arc(0, 0, r, a, a + l); x.stroke(); }
  x.fillStyle = etikett; x.beginPath(); x.arc(0, 0, 58, 0, 2 * PI); x.fill();
  const f = hell(etikett) > 0.55 ? TINTE : PAPIER;
  txt(x, 'Hitster', 0, -28, 17, { f });
  txt(x, 'Seite ' + seite, 0, 30, 12, { f });
  x.fillStyle = TINTE; x.beginPath(); x.arc(0, 0, 9, 0, 2 * PI); x.fill();
  x.restore();
}

/** Plakatgrund: Strahlen, die von der Brille ausgehen */
function sonne(x: X, [grund, strahl]: Grund, w: number) {
  x.fillStyle = grund;
  x.fillRect(-2000, -2000, 6000, 5000);
  x.fillStyle = strahl;
  x.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = w + (i / 16) * 2 * PI, b = a + PI / 16;
    x.moveTo(MX, SY);
    x.lineTo(MX + Math.cos(a) * 3000, SY + Math.sin(a) * 3000);
    x.lineTo(MX + Math.cos(b) * 3000, SY + Math.sin(b) * 3000);
    x.closePath();
  }
  x.fill();
}

const DRUCK = [ORANGE, '#ead7a4', LILA, SENF, '#ead7a4'];
/** Plattenrücken im Regal. Sie heben sich im Takt der Musik. Im Spiel nur in einer Farbe, außen hell und zur Mitte dunkler. */
function ruecken(x: X, pegel: Float32Array, links: number, breit: number, farbe: readonly [string, string] | null, hoch: number) {
  let px = links - 10;
  for (let i = 0; px < links + breit + 10; i++) {
    const w = 17 + rnd(i * 3 + 1) * 34, mitte = Math.abs((px + w / 2 - links) / breit - 0.5) * 2;
    const h = 26 + rnd(i + 40) * 34 + (pegel[Math.min(47, Math.round(mitte * 40))] ?? 0) * hoch * (0.7 + rnd(i + 80) * 0.6);
    x.fillStyle = farbe ? fm(farbe[0], farbe[1], (1 - Math.min(1, mitte)) ** 1.2) : DRUCK[Math.floor(rnd(i + 7) * DRUCK.length)]!;
    x.fillRect(px, REGAL - h, w, h + 4);
    px += w + (farbe ? 9 : 7);
  }
}

export function starteWand(leinwand: HTMLCanvasElement, lies: () => Bild | null) {
  const x = leinwand.getContext('2d')!;
  const ruhig = matchMedia('(prefers-reduced-motion: reduce)');
  const daten = new Uint8Array(64);
  const pegel = new Float32Array(48);
  let bild = 0, letzt = performance.now() / 1000, winkel = 0, tempo = 0, zuletzt = 0, drehung = 0.05;
  const lichter = machLichter();
  let grund: { alt: Grund; neu: Grund; t: number } = { alt: [PAPIER, PAPIER, PAPIER, PAPIER], neu: [PAPIER, PAPIER, PAPIER, PAPIER], t: -99 };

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
    const s = Math.min(innerWidth / 1920, innerHeight / 1080), q = kl(s * devicePixelRatio, 0.5, 1.5);
    const vw = innerWidth / s, vh = innerHeight / s, W = Math.round(vw * q), H = Math.round(vh * q);
    if (leinwand.width !== W || leinwand.height !== H) { leinwand.width = W; leinwand.height = H; }
    const dx = (vw - 1920) / 2, dy = (vh - 1080) / 2;

    const auf = stand.phase === 'AUFLOESUNG' ? stand.aufloesung : null;
    const u = auf ? phasenZeit(stand, b.empfangen) / 1000 : 0; // Sekunden seit Beginn der Auflösung
    const offen = !!auf && aufgedeckt(stand, b.empfangen);
    const v = u - REGELN.spannungMs / 1000; // Sekunden seit dem Urteil
    const aktiv = stand.spieler.find((p) => p.id === stand.aktiv);
    const farbeVon = (id: string | null | undefined) => stand.spieler.find((p) => p.id === id)?.farbe;
    const ende = stand.phase === 'ENDE', lobby = stand.phase === 'LOBBY';

    /* Grundfarbe: läuft wie frische Farbe von der Brille aus übers Papier */
    const letzter = stand.phase === 'EINSPRUCH' ? stand.einsprueche.at(-1) : undefined;
    const sE = seit(t, 'einspruch', letzter ? stand.nr + letzter.spieler : '');
    const sEnde = seit(t, 'ende', ende);
    const ziel = letzter && sE < 1.6 ? pastell(farbeVon(letzter.spieler)!) : grundton(stand, offen);
    if (ziel.join() !== grund.neu.join()) grund = { alt: grund.neu, neu: ziel, t };
    const um = still ? 1 : aus(0, 0.7, t - grund.t);
    const dunkel = istDunkel(grund.neu), vorn = dunkel ? PAPIER : TINTE;
    /** Kräftiges Grün oder Rot */
    const satt = dunkel && offen;
    /** Der verrutschte Zweitdruck unter großer Schrift */
    const zweit = satt ? TINTE : ORANGE;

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
    // Beginnt der Song von vorn, dreht jemand die Platten zurück
    const zurueck = still ? null : b.scratcht(), dreht = zurueck === null ? tempo : 3.5 * scratchTempo(zurueck);
    winkel += dreht * dt;
    drehung += dreht * dt * 0.008;

    const schlag = still ? 0 : Math.max(
      letzter && sE < 0.8 ? Math.exp(-sE * 7) : 0,
      ...(auf ? [...EINSCHLAG, 2.6].map((z) => (u > z && u < z + 0.8 ? Math.exp(-(u - z) * 8) : 0)) : []),
    );

    x.setTransform(q, 0, 0, q, 0, 0);
    x.globalAlpha = 1;
    x.translate(dx + Math.sin(t * 91) * schlag * 9, dy + Math.sin(t * 113) * schlag * 9);
    if (um < 1) {
      sonne(x, grund.alt, drehung);
      x.save();
      x.beginPath(); x.arc(MX, SY, um * (1250 + dx + dy), 0, 2 * PI); x.clip();
      sonne(x, grund.neu, drehung);
      x.restore();
    } else sonne(x, grund.neu, drehung);

    /* Zeigt von der Brille auf die gelegte Karte */
    const karten = auf ? auf.zeitleiste.length : (aktiv?.karten.length ?? 0);
    const luecke = auf ? auf.luecke : stand.luecke;
    if (!lobby && !ende && luecke !== null && karten) {
      const m = leistenMasse(karten, luecke), f = satt ? PAPIER : offen ? SCHLECHT : SENF;
      x.fillStyle = fa(f, satt ? 0.26 : dunkel ? 0.85 : 0.6);
      x.beginPath(); x.moveTo(MX - 14, SY); x.lineTo(MX + 14, SY); x.lineTo(m.gelegt + m.w, 812); x.lineTo(m.gelegt, 812); x.fill();
    }

    if (ende) lichter(x, { t, schlag: b.schlag(), seit: sEnde, still, rand: dx });

    /* Regal mit Plattenrücken */
    ruecken(x, pegel, -dx, vw, lobby || ende ? null : [grund.neu[2], grund.neu[3]], lobby || ende ? 120 : 250);
    x.fillStyle = TINTE;
    x.beginPath();
    x.moveTo(-dx - 20, 1100 + dy);
    for (let i = 0; i <= 120; i++) x.lineTo(-dx - 20 + ((vw + 40) * i) / 120, REGAL + rnd(i) * 3);
    x.lineTo(vw - dx + 20, 1100 + dy);
    x.fill();

    /* Brille */
    x.save();
    x.translate(MX, MY - (still ? 0 : bass * 12));
    x.rotate(still ? 0 : Math.sin(t * 0.7) * 0.006 + Math.sin(t * 40) * schlag * 0.01);
    x.translate(-MX, -MY);
    for (const seite of [-1, 1] as const) {
      const cx = MX + seite * AB;
      // Striche im Takt
      x.save();
      x.translate(cx, MY);
      x.lineWidth = 11;
      for (let i = 0; i < 28; i++) {
        const a = (seite < 0 ? PI : 0) + seite * mi(-1.9, 1.9, i / 27), w = pegel[Math.abs(i - 14) + 2] ?? 0;
        // Nichts hinter Schildern, Einstellungen und Ansagen
        const y = Math.sin(a), mitText = stand.phase !== 'HOEREN' || !!stand.uebersprungen;
        if (w < 0.04 || y < (lobby ? 0.65 : -0.45) || (mitText && !lobby && y > 0.72)) continue;
        x.strokeStyle = satt ? [PAPIER, TINTE][i % 2]! : [ORANGE, LILA, SENF][i % 3]!;
        x.beginPath(); x.moveTo(Math.cos(a) * 232, Math.sin(a) * 232); x.lineTo(Math.cos(a) * (236 + w * 62), Math.sin(a) * (236 + w * 62)); x.stroke();
      }
      x.restore();
    }
    x.fillStyle = dunkel ? '#0f0b13' : TINTE;
    x.fill(brillenPfad(), 'evenodd');
    for (const seite of [-1, 1] as const) platte(x, MX + seite * AB, MY, winkel, ende ? SENF : aktiv && !lobby ? aktiv.farbe : seite < 0 ? ORANGE : LILA, seite < 0 ? 'A' : 'B');
    // Was in den Gläsern steht
    const glas = (text: [string, string], h: number, k: [number, number] = [1, 1], al: [number, number] = [1, 1]) => {
      for (const i of [0, 1] as const) {
        const cx = MX + (i ? AB : -AB);
        x.save();
        x.globalAlpha = al[i];
        x.fillStyle = TINTE; x.beginPath(); x.arc(cx, MY, R - 13, 0, 2 * PI); x.fill();
        x.restore();
        druck(x, text[i], cx, MY, pass(text[i], h, 226), { f: PAPIER, k: k[i], al: al[i] });
      }
    };
    if (lobby) glas([stand.code.slice(0, 2), stand.code.slice(2)], 168);
    if (ende) {
      const n = Math.max(...stand.spieler.filter((p) => stand.sieger.includes(p.id)).map((p) => p.karten.length), 0);
      glas([String(n), n === 1 ? 'Karte' : 'Karten'], 176);
    }
    if (auf) {
      const jahr = String(auf.karte.jahr);
      const wucht = (a: number) => (still ? (u > a ? 1 : 0) : u < a ? 0 : mi(2.7, 1, aus(a, a + 0.3, u)));
      const da = (a: number) => st(a, a + 0.12, u);
      glas([jahr.slice(0, 2), jahr.slice(2)], 192, [wucht(1.3), wucht(1.7)], [da(1.3), da(1.7)]);
    }
    x.restore();
    if (auf && u < 1.3) druck(x, 'Das Jahr ist …', MX, 660, 88, { f: vorn, u: zweit, al: st(0.15, 0.4, u) });
    if (lobby) druck(x, 'Hitster', MX, 84, 104);

    /* Mitte: Ansage, Titel, Sieger */
    const zeile = (s: string, y: number, h: number, breit: number, al = 1, k = 1) => druck(x, s, MX, y, pass(s, h, breit), { f: vorn, u: zweit, al, k });
    const rein = (a: number) => (still ? 1 : mi(1.7, 1, aus(a, a + 0.35, u)));
    if (stand.phase === 'PLATZIEREN') zeile('Wohin gehört der Song?', 662, 62, 1300);
    if (stand.phase === 'EINSPRUCH') zeile(stand.luecke === null ? 'Nichts gelegt!' : 'Liegt das richtig?', 654, 62, 1300);
    if (stand.phase === 'HOEREN' && stand.uebersprungen) {
      const w = stand.uebersprungen, titel = `Das war: ${w.titel}`, wer = `${w.interpret}, ${w.jahr}`;
      txt(x, titel, MX, 640, pass(titel, 46, 1700), { f: vorn });
      txt(x, wer, MX, 710, pass(wer, 40, 1500), { f: vorn });
    }
    if (auf && u > 2.1) {
      zeile(auf.karte.titel, 643, 60, 1500, st(2.1, 2.25, u), rein(2.1));
      txt(x, auf.karte.interpret, MX, 704, pass(auf.karte.interpret, 38, 1300), { f: vorn, al: st(2.2, 2.4, u) });
    }
    if (ende) {
      const s = stand.spieler.filter((p) => stand.sieger.includes(p.id)).map((p) => p.name);
      const wer = s.join(' & '), tut = s.length > 1 ? 'gewinnen!' : 'gewinnt!', k = still ? 1 : feder(0, 0.5, sEnde);
      // Zwischen Box und Haus ist Platz für 1020 Pixel, lange Namen bekommen zwei Zeilen
      if (pass(`${wer} ${tut}`, 130, 1020) > 95) zeile(`${wer} ${tut}`, 674, 116, 1020, 1, k);
      else { zeile(wer, 644, 72, 1020, 1, k); zeile(tut, 718, 48, 1020, 1, k); }
    }

    if (offen && auf.gewinner && !still) konfetti(x, v, [farbeVon(auf.gewinner)!, TINTE, PAPIER, ORANGE], 120, dx);
    if (ende && !still) konfetti(x, sEnde % 9, [farbeVon(stand.sieger[0]) ?? ORANGE, TINTE, PAPIER, LILA], 140, dx);

    /* Links: wer ist dran, Einspruch, Urteil */
    const links = (kopf: string, unten: string, f: string, u0: number) => {
      druck(x, kopf, 256, 346, pass(kopf, 118, 410), { f: vorn, u: f, k: still ? 1 : feder(0, 0.42, u0) });
      txt(x, unten, 256, 460, pass(unten, 54, 420), { f: vorn, al: st(0.12, 0.35, u0) });
    };
    if (aktiv && (stand.phase === 'HOEREN' || stand.phase === 'PLATZIEREN')) links(aktiv.name, aktiv.karten.length === stand.ziel - 1 ? 'hat Matchball!' : 'ist dran', aktiv.farbe, seit(t, 'dran', stand.nr));
    if (stand.phase === 'EINSPRUCH') {
      const wer = letzter && stand.spieler.find((p) => p.id === letzter.spieler);
      if (wer) links(wer.name, 'erhebt Einspruch!', wer.farbe, sE);
      else links('Einspruch?', aktiv ? `gegen ${aktiv.name}` : '', ORANGE, seit(t, 'frage', stand.nr));
    }
    if (offen) {
      const gew = stand.spieler.find((p) => p.id === auf.gewinner);
      const kopf = auf.richtig ? 'Richtig!' : gew ? 'Geschnappt!' : auf.luecke === null ? 'Zeit um!' : 'Falsch!';
      links(kopf, gew ? `Karte für ${gew.name}` : 'Karte fliegt raus', dunkel ? TINTE : PAPIER, v);
    }

    /* Rechts: Uhr oder kurze Ansage */
    if (stand.phase === 'HOEREN') druck(x, b.laedt ? 'Song lädt' : 'Hört hin!', 1664, 390, 92, { f: vorn, u: zweit, k: still ? 1 : 1 + bass * 0.12 });
    else if ((stand.phase === 'PLATZIEREN' || stand.phase === 'EINSPRUCH') && stand.restMs !== null && stand.dauerMs) {
      const rest = Math.max(0, stand.dauerMs - phasenZeit(stand, b.empfangen)), sek = Math.ceil(rest / 1000);
      uhr(x, 1664, 402, rest / stand.dauerMs, sek, sek <= (stand.phase === 'EINSPRUCH' ? 3 : 5), still ? 1 : 1 - ((rest / 1000) % 1 || 1));
    }
  };
  male();
  return () => cancelAnimationFrame(bild);
}

let pfad: Path2D | null = null;
/** Umriss an seinem Platz. Entsteht erst beim Malen, weil es Path2D in den Tests nicht gibt. */
function brillenPfad() {
  if (!pfad) { pfad = new Path2D(); pfad.addPath(new Path2D(BRILLE), new DOMMatrix([1, 0, 0, 1, MX, MY])); }
  return pfad;
}

/** Uhr: eine Platte, deren Rand abläuft */
function uhr(x: X, cx: number, cy: number, anteil: number, sek: number, knapp: boolean, takt: number) {
  const a0 = -PI / 2;
  x.save();
  x.fillStyle = TINTE; x.beginPath(); x.arc(cx, cy, 168, 0, 2 * PI); x.fill();
  x.strokeStyle = fa(PAPIER, 0.28); x.lineWidth = 2.5;
  for (const r of [128, 118, 108]) { x.beginPath(); x.arc(cx, cy, r, 0, 2 * PI); x.stroke(); }
  x.strokeStyle = knapp ? ORANGE : SENF; x.lineWidth = 24;
  x.beginPath(); x.arc(cx, cy, 148, a0, a0 + 2 * PI * kl(anteil)); x.stroke();
  x.restore();
  const s = String(sek);
  druck(x, s, cx, cy, Math.min(140, (140 * 180) / br(s, 140)), { f: PAPIER, k: knapp ? 1 + 0.14 * Math.exp(-takt * 5) : 1 });
}
