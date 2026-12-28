import { PI, PAPIER, TINTE, ORANGE, LILA, SENF, FO, kl, mi, st } from './malen';
import { wechsle } from './weg';

/** Flug durch die Platte: Das Plakat fährt auf das Mittelloch zu. Im Loch ist der Tunnel von Anfang an zu sehen,
 *  darum gibt es keinen Schnitt. Sobald er das ganze Bild füllt, wird dahinter die Seite getauscht, ohne neu zu laden. */
const ANFLUG = 1.05, TUNNEL = 0.75, OEFFNEN = 0.65;
/** Danach zeigt sich lieber die gewöhnliche Ladeseite, dort steht mehr */
const HOECHSTENS = 8;
/** Hierhin führt der Flug: Lobby, Beitritt, laufendes Spiel oder eine Fehlermeldung */
const ANGEKOMMEN = '.raumcode, .beitreten, .wartet, .kopfzeile, .runde, .ende, .mitte h1';
/** Maße der Platte wie in Teile.tsx */
const LOCH = 0.07, ETIKETT = 0.4, VINYL = '#1f1923';
const RILLEN = [[0.84, [38, 6, 50, 6]], [0.71, [20, 5, 69, 6]], [0.58, [55, 7, 30, 8]]] as const;
const RINGE = [ORANGE, PAPIER, LILA, SENF, TINTE];

export function fliege(ziel: string, plakat: SVGSVGElement, glas: Element, text: string) {
  const kasten = glas.getBoundingClientRect(), gx = kasten.x + kasten.width / 2, gy = kasten.y + kasten.height / 2;
  const platte = glas.querySelector('.platte')!, m = new DOMMatrix(getComputedStyle(platte).transform);
  const dreh = Math.atan2(m.b, m.a), farbe = getComputedStyle(platte.querySelector('.etikett')!).fill;
  // Der Kasten einer gedrehten Platte ist größer als die Platte
  const r0 = Number(platte.querySelector('.vinyl')!.getAttribute('r')) * plakat.getScreenCTM()!.a;
  plakat.style.transformOrigin = `${gx}px ${gy}px`;
  plakat.style.willChange = 'transform';

  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.className = 'flug';
  c.setAttribute('aria-hidden', 'true');
  document.body.append(c);
  const start = performance.now();
  let da = false, offen = 0;

  const male = () => {
    const t = (performance.now() - start) / 1000;
    const q = Math.min(1.5, devicePixelRatio), W = innerWidth, H = innerHeight, R = Math.hypot(W, H) / 2;
    if (c.width !== Math.round(W * q) || c.height !== Math.round(H * q)) { c.width = Math.round(W * q); c.height = Math.round(H * q); }
    if (!da && t >= ANFLUG) { da = true; wechsle(ziel); }
    if (!offen && da && ((t > ANFLUG + TUNNEL && document.querySelector(ANGEKOMMEN)) || t > HOECHSTENS)) offen = t;
    const zu = offen ? (t - offen) / OEFFNEN : 0;
    if (zu >= 1) { c.remove(); return; }
    requestAnimationFrame(male);

    x.setTransform(q, 0, 0, q, 0, 0);
    x.clearRect(0, 0, W, H);
    // Unterwegs rückt das Loch in die Bildmitte, danach schlingert der Tunnel leicht
    const u = kl(t / ANFLUG), mitte = st(0, 0.8, u), schwank = R * 0.05 * kl((t - ANFLUG) * 2) * (1 - zu);
    const cx = mi(gx, W / 2, mitte) + Math.sin(t * 2.3) * schwank, cy = mi(gy, H / 2, mitte) + Math.cos(t * 1.9) * schwank;
    const s = Math.exp(Math.log((R * 1.15) / (r0 * LOCH)) * u ** 1.55), r = r0 * s;
    x.translate(cx, cy);
    x.save();
    if (!da) {
      plakat.style.transform = `translate(${cx - gx}px, ${cy - gy}px) scale(${s})`;
      // Die Platte noch einmal in scharf, das vergrößerte Plakat wird unscharf
      const w = dreh + t * 1.26 + 3.5 * u * u;
      const kreis = (k: number, f: string) => { x.fillStyle = f; x.beginPath(); x.arc(0, 0, r * k, 0, 2 * PI); x.fill(); };
      x.save();
      x.rotate(w);
      kreis(1, VINYL);
      x.strokeStyle = PAPIER;
      x.lineWidth = r * 0.026;
      for (const [k, strich] of RILLEN) {
        x.setLineDash(strich.map((l) => (l / 100) * 2 * PI * r * k));
        x.beginPath(); x.arc(0, 0, r * k, 0, 2 * PI); x.stroke();
      }
      x.setLineDash([]);
      kreis(ETIKETT, farbe);
      x.strokeStyle = VINYL;
      x.lineWidth = r * 0.055;
      x.beginPath();
      x.moveTo(-r * 0.2, -r * 0.17); x.lineTo(r * 0.2, -r * 0.17);
      x.moveTo(-r * 0.12, r * 0.2); x.lineTo(r * 0.12, r * 0.2);
      x.stroke();
      kreis(LOCH * 1.12, VINYL);
      x.restore();
      x.beginPath(); x.arc(0, 0, r * LOCH, 0, 2 * PI); x.clip();
    }
    /* Der Tunnel: Ring i ist um so größer, je weiter der Flug ist */
    const weg = 20 + t * 5.2, vorn = Math.floor(weg);
    const groesse = (i: number) => R * 0.05 * Math.exp((weg - i) * 0.52);
    for (let i = vorn - 8; i <= vorn; i++) {
      const aussen = groesse(i) * kl((weg - i) * 3), f = RINGE[i % RINGE.length]!;
      x.fillStyle = f;
      x.beginPath(); x.arc(0, 0, i === vorn - 8 ? R * 3 : aussen, 0, 2 * PI); x.fill();
      // Rillen mit Lücken, damit man die Drehung sieht
      const innen = groesse(i + 1), w = t * (i % 2 ? 2.6 : -2) + i;
      x.strokeStyle = f === TINTE ? PAPIER : TINTE;
      x.lineWidth = Math.max(1, aussen * 0.014);
      for (const [k, a, l] of f === TINTE ? [[0.25, 0, 4.6], [0.5, 2, 3.9], [0.75, 4, 4.9]] as const : [[0.35, 1, 1.5], [0.35, 1 + PI, 1.5], [0.68, 2.4, 1.1], [0.68, 2.4 + PI, 1.1]] as const) {
        const rr = innen + (aussen - innen) * k;
        if (rr <= 1) continue;
        x.beginPath(); x.arc(0, 0, rr, w + a, w + a + l); x.stroke();
      }
    }
    x.restore();
    /* In der Mitte geht am Ende die nächste Seite auf */
    if (zu > 0) {
      const auf = R * 1.15 * zu ** 2.2;
      x.fillStyle = TINTE;
      x.beginPath(); x.arc(0, 0, auf * 1.05 + 5, 0, 2 * PI); x.fill();
      x.globalCompositeOperation = 'destination-out';
      x.beginPath(); x.arc(0, 0, auf, 0, 2 * PI); x.fill();
      x.globalCompositeOperation = 'source-over';
    } else if (t > ANFLUG + 1.8) {
      const h = Math.min(W / 16, H / 14);
      x.font = FO(h);
      x.textAlign = 'center';
      const b = x.measureText(text).width;
      x.fillStyle = TINTE;
      x.fillRect(-b / 2 - h, H * 0.3 - h * 1.1, b + h * 2, h * 2.2);
      x.fillStyle = PAPIER;
      x.fillText(text, 0, H * 0.3 + h * 0.5);
    }
  };
  male();
}
