import { useEffect, useRef } from 'react';
import { REGELN, type Stand } from '../shared/typen';
import { EINSCHLAG, phasenZeit } from './bilanz';

/** Soundeffekte des großen Bildschirms: Bläser, Trommeln und Plattenkratzen wie aus einer Funkband.
 *  Alles wird im Browser erzeugt, es gibt keine Dateien. Tonart ist F: C7 spannt, F löst auf. */

/** Eine Zeile Noten: ab wann, welche (MIDI), wie lange */
type Satz = [ab: number, noten: number[], dauer: number][];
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

/** Gefiltertes Rauschen: Snare, Becken, Kratzen */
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
const pauke = (c: BaseAudioContext, z: AudioNode, t: number, laut = 0.8) => { ton(c, z, t, 'sine', 170, 46, laut, 0.42); zisch(c, z, t, laut * 0.35, 0.12, 'bandpass', 1900); };
const becken = (c: BaseAudioContext, z: AudioNode, t: number, laut = 0.22, aus = 1.5) => void zisch(c, z, t, laut, aus, 'highpass', 6500);

/** Bläsersatz */
function blech(c: BaseAudioContext, ziel: AudioNode, t: number, satz: Satz, laut = 0.16) {
  for (const [ab, noten, dauer] of satz) {
    const a = t + ab, fi = c.createBiquadFilter(), g = c.createGain();
    fi.type = 'lowpass'; fi.Q.value = 1.4;
    fi.frequency.setValueAtTime(500, a);
    fi.frequency.linearRampToValueAtTime(4200, a + 0.045);
    fi.frequency.setTargetAtTime(1900, a + 0.06, 0.12);
    g.gain.setValueAtTime(0, a);
    g.gain.linearRampToValueAtTime(laut, a + 0.018);
    g.gain.setTargetAtTime(laut * 0.7, a + 0.05, 0.1);
    g.gain.setTargetAtTime(0, a + dauer, 0.05);
    fi.connect(g).connect(ziel);
    for (const n of noten) for (const v of [-6, 6]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      // Bläser schleifen von unten an
      o.frequency.setValueAtTime(hz(n) * 0.965, a);
      o.frequency.exponentialRampToValueAtTime(hz(n), a + 0.04);
      o.detune.value = v;
      o.connect(fi);
      o.start(a); o.stop(a + dauer + 0.4);
    }
  }
}

/** Platte von Hand vor und zurück */
function kratzen(c: BaseAudioContext, ziel: AudioNode, t: number, laut = 0.5) {
  for (const [ab, von, bis, d] of [[0, 700, 3200, 0.09], [0.1, 2800, 600, 0.13]] as const) {
    const fi = zisch(c, ziel, t + ab, laut, d, 'bandpass', von, 4);
    fi.frequency.setValueAtTime(von, t + ab);
    fi.frequency.exponentialRampToValueAtTime(bis, t + ab + d);
  }
}

const F = [53, 65, 69, 72, 77], C7 = [48, 64, 70, 72, 76], DES7 = [49, 65, 71, 73, 77], B = [46, 65, 70, 74, 77];
export const KLANG = {
  /** Trommelwirbel, der anschwillt, bis das Jahr einschlägt */
  wirbel(c: BaseAudioContext, z: AudioNode, t: number, dauer: number) {
    for (let s = 0; s < dauer - 0.03; s += 0.042) zisch(c, z, t + s, 0.15 + 1.2 * (s / dauer) ** 1.5, 0.07, 'bandpass', 2300 + Math.random() * 500, 0.6);
  },
  /** Erste und zweite Hälfte der Jahreszahl */
  jahr(c: BaseAudioContext, z: AudioNode, t: number, haelfte: number) {
    pauke(c, z, t, haelfte ? 1 : 0.8);
    blech(c, z, t, [[0, haelfte ? DES7 : C7, haelfte ? 0.3 : 0.14]], 0.12);
    if (haelfte) becken(c, z, t, 0.12, 0.7);
  },
  richtig(c: BaseAudioContext, z: AudioNode, t: number) {
    blech(c, z, t, [[0, C7, 0.08], [0.14, C7, 0.08], [0.28, F, 0.75]], 0.13);
    pauke(c, z, t + 0.28); becken(c, z, t + 0.28);
  },
  geschnappt(c: BaseAudioContext, z: AudioNode, t: number) {
    kratzen(c, z, t);
    blech(c, z, t, [[0.28, C7, 0.08], [0.42, F, 0.7]], 0.13);
    pauke(c, z, t + 0.42); becken(c, z, t + 0.42);
  },
  /** Posaune mit Dämpfer: wah, wah, waaah */
  falsch(c: BaseAudioContext, z: AudioNode, t: number) {
    for (const [ab, n, d] of [[0, 58, 0.24], [0.3, 57, 0.24], [0.6, 56, 0.8]] as const) {
      const a = t + ab, o = c.createOscillator(), fi = c.createBiquadFilter(), g = c.createGain(), w = c.createOscillator(), wg = c.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(hz(n), a);
      if (d > 0.5) o.frequency.linearRampToValueAtTime(hz(n - 1.5), a + d);
      w.frequency.value = 6; wg.gain.value = d > 0.5 ? 26 : 0; w.connect(wg).connect(o.detune);
      fi.type = 'bandpass'; fi.Q.value = 2.2;
      fi.frequency.setValueAtTime(420, a); fi.frequency.linearRampToValueAtTime(1500, a + 0.09); fi.frequency.linearRampToValueAtTime(480, a + d);
      g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(1.3, a + 0.03); g.gain.setTargetAtTime(0, a + d - 0.05, 0.05);
      o.connect(fi).connect(g).connect(z);
      for (const q of [o, w]) { q.start(a); q.stop(a + d + 0.4); }
    }
  },
  einspruch(c: BaseAudioContext, z: AudioNode, t: number) {
    kratzen(c, z, t, 0.65);
    blech(c, z, t + 0.22, [[0, [48, 54, 60, 66], 0.22]], 0.15);
    pauke(c, z, t + 0.22, 0.7);
  },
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
  /** Fanfare, danach setzt die Lobbymusik ein */
  sieg(c: BaseAudioContext, z: AudioNode, t: number) {
    blech(c, z, t, [[0, C7, 0.09], [0.16, C7, 0.09], [0.32, C7, 0.09], [0.48, F, 0.3], [0.96, B, 0.16], [1.2, C7, 0.16], [1.44, [...F, 81], 1.15]], 0.12);
    for (const [ab, l] of [[0.48, 0.9], [0.96, 0.7], [1.2, 0.7], [1.44, 1]] as const) pauke(c, z, t + ab, l);
    for (let s = 0; s < 0.24; s += 0.06) zisch(c, z, t + 1.2 + s, 0.1 + s * 0.5, 0.06, 'bandpass', 2400);
    becken(c, z, t + 0.48, 0.16, 0.6); becken(c, z, t + 1.44, 0.3, 2);
    for (const [i, n] of [77, 81, 84, 89].entries()) ton(c, z, t + 1.56 + i * 0.09, 'triangle', hz(n), hz(n), 0.16, 0.45);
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
export const SIEG_MS = 2700;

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
      }
      const z = ziel!, t = c.currentTime + 0.01;
      z.gain.value = ton.laut;
      if (frisch) { sek = 99; letztes = -1; if (s.phase !== 'AUFLOESUNG') still(); }

      if (s.phase === 'EINSPRUCH' && vorher === 'EINSPRUCH' && !frisch && s.einsprueche.length > einsprueche) KLANG.einspruch(c, z, t);
      if (s.phase === 'ENDE' && vorher === 'AUFLOESUNG') KLANG.sieg(c, z, t);

      const u = phasenZeit(s, empfangen) / 1000;
      if ((s.phase === 'PLATZIEREN' || s.phase === 'EINSPRUCH') && s.restMs !== null && s.dauerMs) {
        const rest = Math.ceil(s.dauerMs / 1000 - u);
        // Beim Einspruch ist die Zeit kurz, da tickt es erst zum Schluss
        if (rest !== sek && rest >= 1 && rest <= (s.phase === 'EINSPRUCH' ? 5 : 10)) KLANG.tick(c, z, t, rest);
        sek = rest;
      }

      const a = s.phase === 'AUFLOESUNG' ? s.aufloesung : null, urteil = REGELN.spannungMs / 1000;
      ton.leiser(!!a && u < urteil + 1.6);
      if (a) {
        const stellen = [0, ...EINSCHLAG, urteil, urteil + 1.15];
        for (let i = letztes + 1; i < stellen.length && u >= stellen[i]!; i++) {
          letztes = i;
          if (u - stellen[i]! > 0.3) continue;
          if (i === 0) {
            wirbel = c.createGain();
            wirbel.connect(z);
            KLANG.wirbel(c, wirbel, t, EINSCHLAG[0] - u);
          }
          if (i === 1 || i === 2) KLANG.jahr(c, z, t, i - 1);
          if (i === 3) KLANG[a.richtig ? 'richtig' : a.gewinner ? 'geschnappt' : 'falsch'](c, z, t);
          if (i === 4 && a.chipBekommen) KLANG.chip(c, z, t);
        }
      }
      fertig();
    }, 25);
    return () => { clearInterval(uhr); still(); };
  }, []);
}
