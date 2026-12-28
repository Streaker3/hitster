import { useEffect, useRef } from 'react';
import { REGELN, type Stand } from '../shared/typen';
import { EINSCHLAG, KLAU, phasenZeit } from './bilanz';

/** Soundeffekte des großen Bildschirms. Bläser und Schlagzeug sind mit echten Instrumentenaufnahmen eingespielt
 *  (songs/klaenge.mjs), nur Holzblock und Klingeln entstehen im Browser. */
const DATEIEN = import.meta.glob<string>('./klang/{wirbel,jahr1,jahr2,richtig,geschnappt,falsch,einspruch,ankunft,sieg}.mp3', { eager: true, query: '?url', import: 'default' });
type Name = 'wirbel' | 'jahr1' | 'jahr2' | 'richtig' | 'geschnappt' | 'falsch' | 'einspruch' | 'ankunft' | 'sieg';
const puffer = new Map<string, AudioBuffer>();
/** Lädt alles vor, sobald es Ton gibt. Was fehlt, bleibt still, das Spiel läuft weiter. */
function ladeKlaenge(c: BaseAudioContext) {
  for (const [pfad, url] of Object.entries(DATEIEN)) {
    const name = /(\w+)\.mp3$/.exec(pfad)![1]!;
    const hole = (mal: number) => fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => c.decodeAudioData(b))
      .then((b) => void puffer.set(name, b))
      .catch(() => { if (mal < 5) setTimeout(() => void hole(mal + 1), 2000 * mal); });
    if (!puffer.has(name)) void hole(1);
  }
}
function spiele(c: BaseAudioContext, ziel: AudioNode, t: number, name: Name, laut = 1, ab = 0) {
  const b = puffer.get(name);
  if (!b || ab >= b.duration) return;
  const q = c.createBufferSource(), g = c.createGain();
  q.buffer = b;
  g.gain.value = laut;
  q.connect(g).connect(ziel);
  q.start(t, ab);
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

const rauschen = new WeakMap<BaseAudioContext, AudioBuffer>();
function krach(c: BaseAudioContext) {
  let b = rauschen.get(c);
  if (!b) {
    b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    rauschen.set(c, b);
  }
  return b;
}

/** Lautstärke, die schnell da ist und ausklingt */
function huelle(c: BaseAudioContext, ziel: AudioNode, t: number, laut: number, an: number, aus: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(laut, t + an);
  g.gain.exponentialRampToValueAtTime(0.0001, t + an + aus);
  g.connect(ziel);
  return g;
}

/** Gefiltertes Rauschen für den Anschlag */
function zisch(c: BaseAudioContext, ziel: AudioNode, t: number, laut: number, aus: number, art: BiquadFilterType, f: number, guete = 0.8) {
  const q = c.createBufferSource(), fi = c.createBiquadFilter();
  q.buffer = krach(c);
  fi.type = art; fi.frequency.value = f; fi.Q.value = guete;
  q.connect(fi).connect(huelle(c, ziel, t, laut, 0.003, aus));
  q.start(t, Math.random()); q.stop(t + aus + 0.05);
  return fi;
}

function ton(c: BaseAudioContext, ziel: AudioNode, t: number, form: OscillatorType, von: number, bis: number, laut: number, aus: number) {
  const o = c.createOscillator();
  o.type = form;
  o.frequency.setValueAtTime(von, t);
  o.frequency.exponentialRampToValueAtTime(bis, t + aus * 0.45);
  o.connect(huelle(c, ziel, t, laut, 0.004, aus));
  o.start(t); o.stop(t + aus + 0.05);
}

export const KLANG = {
  chip(c: BaseAudioContext, z: AudioNode, t: number) {
    for (const [ab, n] of [[0, 88], [0.09, 93]] as const) { ton(c, z, t + ab, 'sine', hz(n), hz(n) * 0.999, 0.26, 0.5); ton(c, z, t + ab, 'sine', hz(n) * 2.76, hz(n) * 2.75, 0.07, 0.18); }
  },
  /** Holzblock, in den letzten drei Sekunden höher und lauter */
  tick(c: BaseAudioContext, z: AudioNode, t: number, sek: number) {
    const knapp = sek <= 3, f = knapp ? 1500 : sek % 2 ? 850 : 1080;
    ton(c, z, t, 'triangle', f * 1.25, f, knapp ? 1.3 : 0.95, knapp ? 0.12 : 0.09);
    zisch(c, z, t, knapp ? 0.6 : 0.4, 0.025, 'bandpass', f * 2.2, 2);
    if (knapp) ton(c, z, t + 0.13, 'triangle', f * 1.25, f, 0.8, 0.09);
  },
};
/** Hier laufen alle Effekte zusammen. Der Begrenzer verhindert Knacken, wenn viel zugleich spielt. */
export function mischpult(c: BaseAudioContext) {
  const ein = c.createGain(), deckel = c.createDynamicsCompressor(), raus = c.createGain();
  deckel.threshold.value = -14; deckel.ratio.value = 12; deckel.attack.value = 0.001; deckel.release.value = 0.12;
  raus.gain.value = 0.62;
  ein.connect(deckel).connect(raus).connect(c.destination);
  return ein;
}
/** So lange hat die Fanfare den Raum für sich */
export const SIEG_MS = 4100;
/** Der Wirbel in der Datei läuft nach so vielen Sekunden auf den Einschlag */
const WIRBEL = 1.42;

/** Hört dem Spielstand zu und spielt im richtigen Moment. Neu geladene Seiten holen Verpasstes nicht nach. */
export function useEffekte(stand: Stand | null, empfangen: number, ton: { ctx: { current: AudioContext | null }; leiser: (an: boolean) => void; laut: number }) {
  const jetzt = useRef({ stand, empfangen, ton });
  jetzt.current = { stand, empfangen, ton };
  useEffect(() => {
    let ziel: GainNode | null = null, von: AudioContext | null = null;
    let wirbel: GainNode | null = null;
    let zug = '', sek = 99, einsprueche = 0, phase = '', letztes = -1;
    const still = () => { if (wirbel && von) wirbel.gain.setTargetAtTime(0, von.currentTime, 0.02); wirbel = null; };
    const uhr = setInterval(() => {
      const { stand: s, empfangen, ton } = jetzt.current, c = ton.ctx.current;
      if (!s) return;
      const vorher = phase, neu = `${s.code}${s.nr}${s.phase}`, frisch = neu !== zug;
      const fertig = () => { zug = neu; phase = s.phase; einsprueche = s.einsprueche.length; };
      if (!c || c.state !== 'running' || s.pause) { still(); ton.leiser(false); if (frisch) { sek = 99; letztes = -1; } return fertig(); }
      if (von !== c) {
        von = c;
        ziel = mischpult(c);
        ladeKlaenge(c);
      }
      const z = ziel!, t = c.currentTime + 0.01;
      z.gain.value = ton.laut;
      if (frisch) { sek = 99; letztes = -1; if (s.phase !== 'AUFLOESUNG') still(); }

      if (s.phase === 'EINSPRUCH' && vorher === 'EINSPRUCH' && !frisch && s.einsprueche.length > einsprueche) spiele(c, z, t, 'einspruch');
      if (s.phase === 'ENDE' && vorher === 'AUFLOESUNG') spiele(c, z, t, 'sieg');

      const u = phasenZeit(s, empfangen) / 1000;
      if ((s.phase === 'PLATZIEREN' || s.phase === 'EINSPRUCH') && s.restMs !== null && s.dauerMs) {
        const rest = Math.ceil(s.dauerMs / 1000 - u);
        // Beim Einspruch ist die Zeit kurz, da tickt es erst zum Schluss
        if (rest !== sek && rest >= 1 && rest <= (s.phase === 'EINSPRUCH' ? 5 : 10)) KLANG.tick(c, z, t, rest);
        sek = rest;
      }

      const a = s.phase === 'AUFLOESUNG' ? s.aufloesung : null, urteil = REGELN.spannungMs / 1000;
      ton.leiser(!!a && u < urteil + (a.gewinner && !a.richtig ? 2.3 : 1.9));
      if (a) {
        const stellen = [0, ...EINSCHLAG, urteil, urteil + 1.15, urteil + KLAU.an];
        for (let i = letztes + 1; i < stellen.length && u >= stellen[i]!; i++) {
          letztes = i;
          if (u - stellen[i]! > 0.3) continue;
          if (i === 0) {
            wirbel = c.createGain();
            wirbel.connect(z);
            spiele(c, wirbel, t, 'wirbel', 1, WIRBEL - (EINSCHLAG[0] - u));
          }
          if (i === 1 || i === 2) spiele(c, z, t, i === 1 ? 'jahr1' : 'jahr2');
          if (i === 3) spiele(c, z, t, a.richtig ? 'richtig' : a.gewinner ? 'geschnappt' : 'falsch');
          if (i === 4 && a.chipBekommen) KLANG.chip(c, z, t);
          if (i === 5 && a.gewinner && !a.richtig) spiele(c, z, t, 'ankunft');
        }
      }
      fertig();
    }, 25);
    return () => { clearInterval(uhr); still(); };
  }, []);
}
