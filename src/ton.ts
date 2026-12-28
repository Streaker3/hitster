import { useCallback, useEffect, useRef, useState } from 'react';
import type { Stand } from '../shared/typen';
import type { Sende } from './netz';
import { OHNE_SERVER } from './weg';

/** Am Ende im Hintergrund, da wird geredet */
const AM_ENDE = 0.7;

/** Spielt die Hörprobe auf dem Host und meldet dem Server erst dann „läuft“, wenn wirklich etwas zu hören ist.
 *  Am Spielende laufen so auch die Songs der Sieger, einer nach dem anderen. `still` hält alles an. */
export function useTon(stand: Stand | null, sende: Sende, verbunden: boolean, still: boolean) {
  const el = useRef<HTMLAudioElement | null>(null);
  const analyse = useRef<AnalyserNode | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const daempfer = useRef<GainNode | null>(null);
  const [frei, setFrei] = useState(false); // Browser erlaubt Ton erst nach einem Klick
  const [regler, setRegler] = useState(0.9);
  /** So viele Siegerlieder ließen sich hintereinander nicht laden */
  const [pannen, setPannen] = useState(0);

  if (!el.current) {
    el.current = new Audio();
    el.current.preload = 'auto';
  }

  /** Muss direkt in einem Klick laufen */
  const freischalten = useCallback(() => {
    if (!ctx.current) {
      const c = new AudioContext();
      const a = c.createAnalyser();
      a.fftSize = 128;
      a.smoothingTimeConstant = 0.75;
      c.createMediaElementSource(el.current!).connect(a).connect((daempfer.current = c.createGain())).connect(c.destination);
      ctx.current = c;
      analyse.current = a;
    }
    void ctx.current.resume();
    setFrei(true);
  }, []);

  /** Nimmt den Song zurück, damit Effekte durchkommen */
  const istLeiser = useRef(false);
  const leiser = useCallback((an: boolean) => {
    if (an === istLeiser.current || !daempfer.current) return;
    istLeiser.current = an;
    daempfer.current.gain.setTargetAtTime(an ? 0.3 : 1, ctx.current!.currentTime, an ? 0.08 : 0.5);
  }, []);

  const audio = stand?.audio ?? null;
  const steht = !!stand?.pause || still;
  const ende = stand?.phase === 'ENDE';
  const stumm = !!stand?.stumm, laut = stumm ? 0 : regler;
  /** Wer am Regler dreht, will etwas hören */
  const setLaut = useCallback((n: number) => { setRegler(n); if (stumm) void sende('host:stumm', { an: false }); }, [stumm, sende]);
  useEffect(() => { if (!ende) setPannen(0); }, [ende]);
  // Ohne Server holt der Browser die Hörprobe selbst, nach einer Tonpause noch einmal
  const [geholt, setGeholt] = useState<{ audio: string; url: string } | null>(null);
  useEffect(() => {
    if (!OHNE_SERVER || !audio || steht) return;
    let alt = false;
    void import('./web/musik').then((m) => m.holeTon(audio)).then((u) => {
      if (alt) return;
      if (u) return setGeholt({ audio, url: u });
      if (!ende) return;
      setPannen((n) => n + 1);
      void sende('host:siegerlied', { audio });
    });
    return () => { alt = true; };
  }, [audio, steht, ende, sende]);
  const url = !stand || !audio ? null : !OHNE_SERVER ? `/audio/${stand.code}/${audio}` : geholt?.audio === audio ? geholt.url : null;
  const wartet = stand?.phase === 'HOEREN';

  useEffect(() => {
    const a = el.current!;
    if (!url || !frei || steht) {
      a.pause();
      return;
    }
    a.loop = !ende;
    if (a.dataset.url !== url || a.error) {
      a.dataset.url = url;
      a.src = url;
      a.load();
    }
    let weg = false;
    let unterwegs = false;
    let stumm = 0;
    let vorher = a.currentTime;
    const spiele = () =>
      a.play().catch((e: Error) => {
        if (!weg && e.name === 'NotAllowedError') setFrei(false);
      });
    void spiele();
    // Regelmäßig den echten Zustand ansehen statt sich auf einzelne Ereignisse zu verlassen, die ein Funkloch verschluckt
    const t = setInterval(async () => {
      if (weg || unterwegs) return;
      const c = ctx.current!;
      if (c.state !== 'running') {
        void c.resume();
        if (++stumm > 8) setFrei(false);
        return;
      }
      stumm = 0;
      const spielt = !a.paused && a.currentTime !== vorher;
      vorher = a.currentTime;
      if (ende && (a.ended || a.error)) {
        unterwegs = true;
        setPannen((n) => (a.error ? n + 1 : 0));
        await sende('host:siegerlied', { audio });
        unterwegs = false;
        return;
      }
      if (a.paused && !a.error) void spiele();
      if (!wartet || !verbunden || !(spielt || a.error)) return;
      unterwegs = true;
      await sende('host:ton', { audio, laeuft: !a.error });
      unterwegs = false;
    }, 200);
    return () => {
      weg = true;
      clearInterval(t);
    };
  }, [url, frei, steht, audio, wartet, verbunden, sende, ende]);

  useEffect(() => {
    // Safari auf dem iPad kennt keine Lautstärke, nur stumm
    el.current!.volume = laut * (ende ? AM_ENDE : 1);
    el.current!.muted = laut === 0;
  }, [laut, ende]);
  useEffect(() => () => el.current?.pause(), []);

  return { frei, freischalten, pannen, laut, setLaut, analyse, ctx, leiser };
}
