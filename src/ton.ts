import { useCallback, useEffect, useRef, useState } from 'react';
import type { Stand } from '../shared/typen';
import type { Sende } from './netz';
import { SCRATCH, VORLAUF, scratchTon } from './scratch';
import { type Beat, findeBeat } from './takt';
import { OHNE_SERVER } from './weg';

/** Am Ende im Hintergrund, da wird geredet */
const AM_ENDE = 0.7;

type Spieler = { a: HTMLAudioElement; /** eigener Regler für den Übergang */ blende: GainNode | null; aus: ReturnType<typeof setTimeout> | undefined };

/** Regelt einen Spieler in so vielen Sekunden auf oder ab. Beide Kurven zusammen bleiben gleich laut. */
function blende(c: AudioContext, s: Spieler, auf: 0 | 1, sek: number) {
  const g = s.blende!.gain, von = g.value, t = c.currentTime;
  clearTimeout(s.aus);
  g.cancelScheduledValues(t);
  if (!sek) return void g.setValueAtTime(auf, t);
  if (!auf) s.aus = setTimeout(() => s.a.pause(), sek * 1000 + 50);
  // Wer schnell hintereinander klickt, stört die laufende Kurve. Dann springt der Regler eben.
  try { g.setValueCurveAtTime(Float32Array.from({ length: 33 }, (_, i) => (auf ? Math.sin((i / 32) * (Math.PI / 2)) : von * Math.cos((i / 32) * (Math.PI / 2)))), t, sek); } catch { g.setValueAtTime(auf, t); }
}

/** Spielt die Hörprobe auf dem Host und meldet dem Server erst dann „läuft“, wenn wirklich etwas zu hören ist.
 *  Am Spielende laufen so auch die Songs der Sieger, einer nach dem anderen. `still` hält alles an, `uebergang` sind die Sekunden, in denen ein Song in den nächsten übergeht. */
export function useTon(stand: Stand | null, sende: Sende, verbunden: boolean, still: boolean, uebergang: number) {
  // Zwei Spieler, damit beim Übergang der alte Song noch ausklingen kann. Ohne Übergang spielt immer derselbe.
  const spieler = useRef<Spieler[]>([]);
  const vorn = useRef(0);
  const analyse = useRef<AnalyserNode | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const daempfer = useRef<GainNode | null>(null);
  const [frei, setFrei] = useState(false); // Browser erlaubt Ton erst nach einem Klick
  const [regler, setRegler] = useState(0.9);
  /** So viele Siegerlieder ließen sich hintereinander nicht laden */
  const [pannen, setPannen] = useState(0);

  if (!spieler.current.length)
    spieler.current = [0, 1].map(() => {
      const a = new Audio();
      a.preload = 'auto';
      return { a, blende: null, aus: undefined };
    });

  const baue = useCallback(() => {
    if (ctx.current) return ctx.current;
    const c = (ctx.current = new AudioContext());
    const a = (analyse.current = c.createAnalyser());
    a.fftSize = 128;
    a.smoothingTimeConstant = 0.75;
    a.connect((daempfer.current = c.createGain())).connect(c.destination);
    for (const s of spieler.current) c.createMediaElementSource(s.a).connect((s.blende = c.createGain())).connect(a);
    return c;
  }, []);
  /** Muss direkt in einem Klick laufen */
  const freischalten = useCallback(() => {
    void baue().resume();
    // Safari gibt jeden Spieler einzeln frei, und nur während eines Klicks
    for (const s of spieler.current) if (!s.a.dataset.key) s.a.load();
    setFrei(true);
  }, [baue]);
  /** Ohne Klick: Manche Browser erlauben den Ton schon, weil auf der Startseite geklickt wurde */
  const versuche = useCallback(async () => {
    const c = baue();
    await Promise.race([c.resume().catch(() => {}), new Promise((ok) => setTimeout(ok, 600))]);
    if (c.state === 'running') setFrei(true);
  }, [baue]);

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

  /** Der vorbereitete Scratch zum Song und seit wann er läuft (Zeit des AudioContext) */
  const scratch = useRef<{ audio: string; b: AudioBuffer } | null>(null);
  const scratchAb = useRef(-9);

  /** Bleibt über den Songwechsel hinweg gleich, damit das Umstellen den laufenden Song nicht neu anstößt */
  const blendet = useRef(uebergang);
  blendet.current = uebergang;
  useEffect(() => {
    const alle = spieler.current;
    // Der nächste Song lädt noch: Der alte darf so lange weiterlaufen
    if (audio && !url && frei && !steht && blendet.current) return;
    if (!audio || !url || !frei || steht) {
      for (const s of alle) s.a.pause();
      return;
    }
    let s = alle[vorn.current]!;
    if (s.a.dataset.key !== audio && blendet.current && !s.a.paused && s.blende) {
      // Mitten im Song hat jemand einen anderen angeklickt: Der soll sofort zu hören sein
      const sek = s.a.duration - s.a.currentTime > blendet.current + 1 ? 0.4 : blendet.current;
      blende(ctx.current!, s, 0, sek);
      s = alle[(vorn.current = 1 - vorn.current)]!;
      blende(ctx.current!, s, 1, sek);
    } else if (s.a.dataset.key !== audio) {
      alle[1 - vorn.current]!.a.pause();
      if (s.blende) blende(ctx.current!, s, 1, 0);
    }
    const a = s.a;
    a.loop = !ende;
    if (a.dataset.key !== audio || a.dataset.url !== url || a.error) {
      a.dataset.key = audio;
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
      if (ende && spielt) setPannen(0);
      // Mit Übergang kommt der nächste schon, bevor dieser zu Ende ist
      const bald = blendet.current > 0 && a.duration > 2 * blendet.current && a.duration - a.currentTime <= blendet.current;
      if (ende && (a.ended || a.error || bald)) {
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
    /* Kurz bevor der Song von vorn beginnt: Der Scratch liegt über der Naht, der Song selbst läuft stumm weiter. Klappt das nicht, wiederholt er sich einfach. */
    let q: AudioBufferSourceNode | null = null;
    const naht = ende ? undefined : setInterval(() => {
      const c = ctx.current!, rest = a.duration - a.currentTime, b = scratch.current;
      if (q || !(rest < VORLAUF + 0.12) || a.paused || c.state !== 'running' || b?.audio !== audio || !s.blende || istLeiser.current) return;
      const ab = c.currentTime + Math.max(0, rest - VORLAUF), g = s.blende.gain, laut = c.createGain();
      laut.gain.value = lautJetzt.current;
      q = c.createBufferSource();
      q.buffer = b.b;
      q.connect(laut).connect(analyse.current!);
      q.onended = () => { q = null; };
      q.start(ab);
      scratchAb.current = ab;
      g.cancelScheduledValues(ab);
      g.setValueAtTime(1, ab);
      g.linearRampToValueAtTime(0, ab + 0.012);
      g.setValueAtTime(0, ab + SCRATCH - 0.03);
      g.linearRampToValueAtTime(1, ab + SCRATCH);
    }, 30);
    return () => {
      weg = true;
      clearInterval(t);
      clearInterval(naht);
      if (!q) return;
      q.stop();
      scratchAb.current = -9;
      s.blende!.gain.cancelScheduledValues(0);
      s.blende!.gain.value = 1;
    };
  }, [url, frei, steht, audio, wartet, verbunden, sende, ende]);

  const lautJetzt = useRef(laut);
  lautJetzt.current = laut;
  useEffect(() => {
    for (const { a } of spieler.current) {
      // Safari auf dem iPad kennt keine Lautstärke, nur stumm
      a.volume = laut * (ende ? AM_ENDE : 1);
      a.muted = laut === 0;
    }
  }, [laut, ende]);
  useEffect(() => () => { for (const { a } of spieler.current) a.pause(); }, []);

  /* Den ganzen Song ansehen: im Spiel für den Scratch, am Ende für den Beat der Lichter, der dann fest bleibt */
  const beat = useRef<{ audio: string; b: Beat | null } | null>(null);
  useEffect(() => {
    if (!audio || !url || !frei) return;
    let alt = false;
    void (async () => {
      const c = ctx.current!, d = await c.decodeAudioData(await (await fetch(url)).arrayBuffer());
      if (alt) return;
      if (ende) { beat.current = { audio, b: findeBeat(d.getChannelData(0), d.sampleRate) }; return; }
      const spuren = scratchTon(Array.from({ length: d.numberOfChannels }, (_, i) => d.getChannelData(i)), d.sampleRate);
      const b = c.createBuffer(spuren.length, spuren[0]!.length, d.sampleRate);
      spuren.forEach((sp, i) => b.copyToChannel(sp, i));
      scratch.current = { audio, b };
    })().catch(() => {});
    return () => { alt = true; };
  }, [ende, audio, url, frei]);
  /** Wie viele Schläge der laufende Song schon hinter sich hat, mit Nachkommastellen. null: Gerade läuft nichts. */
  const schlag = useCallback(() => {
    const a = spieler.current[vorn.current]!.a;
    if (a.paused) return null;
    const b = beat.current?.audio === a.dataset.key ? beat.current?.b : null;
    // Funkkopfhörer und Fernseher hinken hinterher, die Lichter warten auf sie
    const t = a.currentTime - (ctx.current?.outputLatency || 0);
    return b ? (t - b.start) / b.laenge : t / 0.5;
  }, []);

  /** Sekunden seit Beginn des Scratchs, null: Es läuft keiner */
  const scratcht = useCallback(() => {
    const u = ctx.current ? ctx.current.currentTime - (ctx.current.outputLatency || 0) - scratchAb.current : -1;
    return u >= 0 && u < SCRATCH ? u : null;
  }, []);

  return { frei, freischalten, versuche, pannen, laut, setLaut, analyse, schlag, scratcht, ctx, leiser };
}
