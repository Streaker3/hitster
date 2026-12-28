import { PI, PAPIER, TINTE, ORANGE, LILA, SENF, FO, kl } from './malen';

/** Flug durch die Platte: Die Startseite fährt ins Mittelloch hinein, die nächste Seite kommt auf der anderen Seite heraus.
 *  Dazwischen lädt der Browser neu. Ein Merker sagt der neuen Seite, dass sie im Tunnel anfangen soll (index.html färbt sie schon vorher dunkel). */
const MERKER = 'hipster-flug';
/** So lange dauert der Tunnel mindestens, dann öffnet er sich, sobald die Seite dahinter steht */
const TUNNEL = 1.15, OEFFNEN = 0.75;
/** Danach zeigt sich lieber die gewöhnliche Ladeseite, dort steht mehr */
const HOECHSTENS = 9;
/** Hierhin führt der Flug: Lobby, Beitritt, laufendes Spiel oder eine Fehlermeldung */
const ANGEKOMMEN = '.raumcode, .beitreten, .wartet, .kopfzeile, .runde, .ende, .mitte h1';

export const merkeFlug = () => { try { sessionStorage.setItem(MERKER, String(Date.now())); } catch { /* dann ohne */ } };

export function fliege() {
  let um = 0;
  try { um = Number(sessionStorage.getItem(MERKER)); sessionStorage.removeItem(MERKER); } catch { /* dann ohne */ }
  if (Date.now() - um > 15_000) return;
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.className = 'flug';
  c.setAttribute('aria-hidden', 'true');
  document.body.append(c);
  const start = performance.now();
  let offen = 0;
  const ringe = [ORANGE, TINTE, SENF, PAPIER, LILA, TINTE];

  const male = () => {
    const t = (performance.now() - start) / 1000;
    const q = Math.min(1.5, devicePixelRatio), W = Math.round(innerWidth * q), H = Math.round(innerHeight * q);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const R = Math.hypot(W, H) / 2;
    if (!offen && ((t > TUNNEL && document.querySelector(ANGEKOMMEN)) || t > HOECHSTENS)) offen = t;
    const zu = offen ? (t - offen) / OEFFNEN : 0;
    if (zu >= 1) { c.remove(); document.documentElement.classList.remove('imflug'); return; }
    requestAnimationFrame(male);

    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = TINTE;
    x.fillRect(0, 0, W, H);
    // Leichtes Schlingern, sonst wirkt es wie eine Zielscheibe
    const cx = W / 2 + Math.sin(t * 2.3) * R * 0.05 * (1 - zu), cy = H / 2 + Math.cos(t * 1.9) * R * 0.05 * (1 - zu);
    x.translate(cx, cy);
    /* Ring i ist um so größer, je weiter der Flug ist. Am Anfang ist noch alles dunkel, die ersten Ringe kommen aus der Mitte. */
    const weg = t * 5.2 + t * t * 0.4, vorn = Math.floor(weg);
    const groesse = (i: number) => R * 0.055 * Math.exp((weg - i) * 0.52);
    for (let i = Math.max(0, vorn - 8); i <= vorn; i++) {
      const r = groesse(i) * kl((weg - i) * 3), f = ringe[i % ringe.length]!;
      if (r > R * 3) continue;
      x.fillStyle = f;
      x.beginPath(); x.arc(0, 0, r, 0, 2 * PI); x.fill();
      // Rillen mit Lücken, damit man die Drehung sieht
      const innen = groesse(i + 1), w = t * (i % 2 ? 2.6 : -2) + i;
      x.strokeStyle = f === TINTE ? PAPIER : TINTE;
      x.lineWidth = Math.max(1, r * 0.012);
      for (const [k, a, l] of f === TINTE ? [[0.25, 0, 4.6], [0.5, 2, 3.9], [0.75, 4, 4.9]] as const : [[0.5, 1, 1.1], [0.5, 1 + PI, 1.1]] as const) {
        const rr = innen + (r - innen) * k;
        if (rr <= 1) continue;
        x.beginPath(); x.arc(0, 0, rr, w + a, w + a + l); x.stroke();
      }
    }
    /* Das Loch in der Mitte: erst dunkel, am Ende geht dort die nächste Seite auf */
    const loch = R * 0.055 * kl(t * 3);
    x.fillStyle = TINTE;
    x.beginPath(); x.arc(0, 0, loch, 0, 2 * PI); x.fill();
    if (zu > 0) {
      const auf = loch + (R * 1.15 - loch) * zu ** 2.6;
      x.fillStyle = PAPIER;
      x.beginPath(); x.arc(0, 0, auf * 1.06 + 4, 0, 2 * PI); x.fill();
      x.globalCompositeOperation = 'destination-out';
      x.beginPath(); x.arc(0, 0, auf, 0, 2 * PI); x.fill();
      x.globalCompositeOperation = 'source-over';
    } else if (t > 2.2) {
      const punkte = '.'.repeat(1 + (Math.floor(t * 2.5) % 3)), h = Math.min(W / 16, H / 14);
      x.font = FO(h);
      x.textAlign = 'center';
      const text = location.hash === '#host' || location.pathname.startsWith('/host') ? 'RAUM WIRD GEÖFFNET' : 'VERBINDE';
      const b = x.measureText(text).width;
      x.fillStyle = TINTE;
      x.fillRect(-b / 2 - h, H * 0.3 - h * 1.1, b + h * 2, h * 2.2);
      x.fillStyle = PAPIER;
      x.fillText(text, 0, H * 0.3 + h * 0.5);
      x.fillText(punkte, b / 2 + h * 0.5, H * 0.3 + h * 0.5);
    }
  };
  male();
}
