import { useEffect, useState } from 'react';
import datei from './klang/groovy-funky-disco.mp3?url';
import { merke } from './netz';

/** Musik auf dem großen Bildschirm, solange kein Song zu raten ist: Startseite, Lobby und ersatzweise am Spielende.
 *  „Groovy Funky Disco“ von Shane Ivers (silvermansound.com, CC BY 4.0), gekürzt. Läuft einmal vom Anfang
 *  und wiederholt dann 56 Takte bei 130 Schlägen je Minute, die Naht ist in der Datei schon überblendet. */
const VON = 24.476;
const BIS = VON + (224 * 60) / 130;
/** Das Stück ist laut abgemischt, und in der Lobby wird geredet */
const GRUND = 0.42;

let ctx: AudioContext | null = null;
let regler: GainNode, analyse: AnalyserNode;
let puffer: Promise<AudioBuffer | null> | null = null;
let quelle: AudioBufferSourceNode | null = null;
let begonnen = 0;
let soll = false;
let laut = 0.9;
let stopp: ReturnType<typeof setTimeout> | undefined;
const hoerer = new Set<() => void>();

/** Der Browser erlaubt Ton erst nach einem Klick */
const gesperrt = () => soll && !!ctx && ctx.state !== 'running';
/** Für die Pegelsäulen, null: gerade keine Lobbymusik */
export const lobbyPegel = () => (soll && quelle ? analyse : null);

const stelle = () => (begonnen && ctx ? ctx.currentTime - begonnen : 0);
const imStueck = (t: number) => (t < BIS ? t : VON + ((t - VON) % (BIS - VON)));

/* Lädt die Seite neu, etwa aus der Lobby zurück zum Start: An derselben Stelle weiterspielen */
const MERKER = 'hipster-musikstelle';
function mitgebracht() {
  try {
    const m = JSON.parse(sessionStorage.getItem(MERKER) ?? 'null') as { t: number; um: number } | null;
    sessionStorage.removeItem(MERKER);
    const her = m ? (Date.now() - m.um) / 1000 : 99;
    return m && her < 5 ? imStueck(m.t + her) : 0;
  } catch {
    return 0;
  }
}

function lege() {
  if (ctx) return ctx;
  const c = (ctx = new AudioContext());
  regler = c.createGain();
  regler.gain.value = 0;
  analyse = c.createAnalyser();
  analyse.fftSize = 128;
  analyse.smoothingTimeConstant = 0.75;
  analyse.connect(regler).connect(c.destination);
  c.onstatechange = () => { void spiele(); hoerer.forEach((f) => f()); };
  const wecke = () => { if (soll && c.state !== 'running') void c.resume(); };
  addEventListener('pointerdown', wecke, true);
  addEventListener('keydown', wecke, true);
  addEventListener('pagehide', () => {
    try { if (soll && quelle) sessionStorage.setItem(MERKER, JSON.stringify({ t: imStueck(stelle()), um: Date.now() })); } catch { /* dann eben von vorn */ }
  });
  return c;
}
const hole = (c: AudioContext) => (puffer ??= fetch(datei)
  .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
  .then((b) => c.decodeAudioData(b))
  .catch(() => (puffer = null)));

async function spiele() {
  if (!soll) return;
  const c = lege();
  const p = await hole(c);
  if (!soll || !p || c.state !== 'running') return;
  clearTimeout(stopp);
  if (!quelle) {
    quelle = c.createBufferSource();
    quelle.buffer = p;
    quelle.loop = true;
    quelle.loopStart = VON;
    quelle.loopEnd = BIS;
    quelle.connect(analyse);
    const ab = mitgebracht();
    quelle.start(0, ab);
    begonnen = c.currentTime - ab;
  }
  regler.gain.setTargetAtTime(laut * GRUND, c.currentTime, 0.25);
}
function setze(an: boolean, wieLaut: number) {
  laut = wieLaut;
  soll = an && laut > 0;
  if (soll) {
    // Ohne vorherigen Klick bleibt das still, dann weckt ihn der erste Klick
    void lege().resume().catch(() => {});
    void spiele();
  } else if (ctx) {
    // Zügig weg, der Song zum Raten soll allein zu hören sein
    regler.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    clearTimeout(stopp);
    stopp = setTimeout(() => { quelle?.stop(); quelle?.disconnect(); quelle = null; }, 900);
  }
  hoerer.forEach((f) => f());
}

/** `an` undefined: Noch ist nicht klar, ob sie passt. Dann läuft weiter, was die Startseite angefangen hat. */
export function useLobbymusik(an: boolean | undefined, wieLaut = 0.9) {
  const [ein, setEin] = useState(() => merke.lies<boolean>('hipster-musik') !== false);
  const [zu, setZu] = useState(false);
  useEffect(() => {
    const f = () => setZu(gesperrt());
    hoerer.add(f);
    return () => void hoerer.delete(f);
  }, []);
  useEffect(() => { if (an !== undefined) setze(an && ein, wieLaut); }, [an, ein, wieLaut]);
  return { ein, gesperrt: zu, stelleUm: () => { merke.setze('hipster-musik', !ein); setEin(!ein); } };
}
