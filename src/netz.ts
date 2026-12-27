import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Antwort, Stand } from '../shared/typen';

/** Kleine Ablage, die auch im privaten Modus nicht abstürzt */
export const merke = {
  lies<T>(name: string): T | null {
    try {
      return JSON.parse(localStorage.getItem(name) ?? 'null') as T | null;
    } catch {
      return null;
    }
  },
  setze(name: string, wert: unknown) {
    try {
      if (wert === null) localStorage.removeItem(name);
      else localStorage.setItem(name, JSON.stringify(wert));
    } catch {
      /* dann eben ohne */
    }
  },
};

export type Sende = <T = object>(name: string, daten?: object) => Promise<Antwort<T>>;

/** Fragt bei zähem Netz weiter, bis der Server wirklich antwortet. Ein Timeout heißt nicht, dass der Raum weg ist.
 *  `gilt` beendet die Schleife, sobald sich die Frage erledigt hat, sonst fragen nach einem Abriss zwei Schleifen zugleich. */
export async function hartnaeckig<T>(sende: Sende, name: string, daten: object | undefined, gilt: () => boolean): Promise<Antwort<T>> {
  for (;;) {
    const a = await sende<T>(name, daten);
    if (a.ok || !a.netz || !gilt()) return a;
    await new Promise((ok) => setTimeout(ok, 700));
    if (!gilt()) return a;
  }
}

export function useNetz(beiVerbindung: (sende: Sende) => void) {
  const [stand, setStand] = useState<Stand | null>(null);
  const [empfangen, setEmpfangen] = useState(0);
  const [verbunden, setVerbunden] = useState(false);
  const [raus, setRaus] = useState<'ersetzt' | 'entfernt' | null>(null);
  const socket = useRef<Socket | null>(null);
  const melde = useRef(beiVerbindung);
  melde.current = beiVerbindung;

  const sende = useRef<Sende>(async (name, daten = {}) => {
    const s = socket.current;
    if (!s?.connected) return { ok: false, netz: true, fehler: 'Keine Verbindung. Einen Moment …' };
    try {
      return await s.timeout(5000).emitWithAck(name, daten);
    } catch {
      return { ok: false, netz: true, fehler: 'Der Server antwortet nicht.' };
    }
  }).current;

  useEffect(() => {
    const s = io({ reconnectionDelay: 300, reconnectionDelayMax: 1500 });
    socket.current = s;
    s.on('connect', () => {
      setVerbunden(true);
      melde.current(sende);
    });
    s.on('disconnect', () => setVerbunden(false));
    s.on('stand', (x: Stand) => {
      setStand(x);
      setEmpfangen(performance.now());
    });
    for (const grund of ['ersetzt', 'entfernt'] as const)
      s.on(grund, () => {
        setRaus(grund);
        s.disconnect();
      });
    // Handys schlafen ein: beim Aufwachen sofort neu verbinden statt auf den Timeout zu warten
    const wach = () => {
      if (document.visibilityState === 'visible' && !s.connected && s.active) s.connect();
    };
    document.addEventListener('visibilitychange', wach);
    return () => {
      document.removeEventListener('visibilitychange', wach);
      s.disconnect();
    };
  }, [sende]);

  return { stand, empfangen, verbunden, raus, sende, setStand };
}

/** Restsekunden, unabhängig von der Uhr des Handys */
export function useRest(stand: Stand | null, empfangen: number): number | null {
  const [, tick] = useState(0);
  const rest = stand?.restMs ?? null;
  const steht = !!stand?.pause;
  useEffect(() => {
    if (rest === null || steht) return;
    const t = setInterval(() => tick((x) => x + 1), 200);
    return () => clearInterval(t);
  }, [rest, steht, empfangen]);
  if (rest === null) return null;
  return Math.max(0, steht ? rest : rest - (performance.now() - empfangen));
}
export const alsUhr = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
