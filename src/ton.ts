import { useCallback, useEffect, useRef, useState } from 'react';
import type { Stand } from '../shared/typen';
import type { Sende } from './netz';

/** Spielt die Hörprobe auf dem Host und meldet dem Server erst dann „läuft“, wenn wirklich etwas zu hören ist. */
export function useTon(stand: Stand | null, sende: Sende, verbunden: boolean) {
  const el = useRef<HTMLAudioElement | null>(null);
  const analyse = useRef<AnalyserNode | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const [frei, setFrei] = useState(false); // Browser erlaubt Ton erst nach einem Klick
  const [laut, setLaut] = useState(0.9);

  if (!el.current) {
    el.current = new Audio();
    el.current.loop = true;
    el.current.preload = 'auto';
  }

  /** Muss direkt in einem Klick laufen */
  const freischalten = useCallback(() => {
    if (!ctx.current) {
      const c = new AudioContext();
      const a = c.createAnalyser();
      a.fftSize = 128;
      a.smoothingTimeConstant = 0.75;
      c.createMediaElementSource(el.current!).connect(a).connect(c.destination);
      ctx.current = c;
      analyse.current = a;
    }
    void ctx.current.resume();
    setFrei(true);
  }, []);

  const audio = stand?.audio ?? null;
  const url = stand && audio ? `/audio/${stand.code}/${audio}` : null;
  const steht = !!stand?.pause;
  const wartet = stand?.phase === 'HOEREN';

  useEffect(() => {
    const a = el.current!;
    if (!url || !frei || steht) {
      a.pause();
      return;
    }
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
  }, [url, frei, steht, audio, wartet, verbunden, sende]);

  useEffect(() => {
    el.current!.volume = laut;
  }, [laut]);
  useEffect(() => () => el.current?.pause(), []);

  return { frei, freischalten, laut, setLaut, analyse };
}
