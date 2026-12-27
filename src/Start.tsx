import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Brille, Klang } from './Teile';
import { useLobbymusik } from './lobbymusik';
import { FERTIG, SCHLAG, starteSchau, type Regie } from './schau';
import { HOST, raumPfad } from './weg';

const gesehen = () => { try { return !!sessionStorage.getItem('hipster-vorspann'); } catch { return false; } };

export function Start({ falsch }: { falsch?: string }) {
  const [code, setCode] = useState((falsch ?? '').replace(/[^A-Z]/g, '').slice(0, 4));
  const [klein] = useState(() => matchMedia('(max-width: 640px)').matches);
  const [ruhig] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  // Den ganzen Vorspann gibt es einmal, danach nur noch den Einschlag. Wer sich beim Code vertippt hat, will gleich weiter.
  const [ab] = useState(() => (ruhig || falsch ? 9 : gesehen() ? 1.45 : 0));
  const [schau, setSchau] = useState(true);
  const [laeuft, setLaeuft] = useState(false);
  const [da, setDa] = useState(ab > FERTIG);
  const [weg, setWeg] = useState(false);
  // Nur auf großen Bildschirmen. Wer mitspielt, hört die Musik von dort.
  const [mit, setMit] = useState(false);
  const musik = useLobbymusik(!klein && !mit);
  const leinwand = useRef<HTMLCanvasElement>(null);
  const rahmen = useRef<HTMLDivElement>(null);
  const regie = useRef<Regie | null>(null);

  useEffect(() => {
    const r = (regie.current = starteSchau(leinwand.current!, rahmen.current!, { ab, ruhig, bereit: () => setLaeuft(true), kaputt: () => { setSchau(false); setDa(true); } }));
    if (!r) { setSchau(false); setDa(true); return; }
    try { sessionStorage.setItem('hipster-vorspann', '1'); } catch { /* dann eben jedes Mal */ }
    return () => r.stopp();
  }, [ab, ruhig]);

  useEffect(() => {
    if (da) return;
    // Braucht ein schwaches Gerät zu lange für den Aufbau, kommen die Knöpfe ohne Vorspann
    let t = setTimeout(() => setDa(true), laeuft ? (FERTIG - ab) * 1000 : 2000);
    // Klick oder Taste springt direkt zum Einschlag
    const los = () => {
      regie.current?.ueberspringe();
      clearTimeout(t);
      t = setTimeout(() => setDa(true), (FERTIG - SCHLAG) * 1000);
    };
    addEventListener('pointerdown', los, { once: true });
    addEventListener('keydown', los, { once: true });
    return () => { clearTimeout(t); removeEventListener('pointerdown', los); removeEventListener('keydown', los); };
  }, [da, ab, laeuft]);

  // Zurück-Taste: Die Seite kommt aus dem Speicher und soll wieder bedienbar sein
  useEffect(() => {
    const h = (e: PageTransitionEvent) => { if (e.persisted) { setWeg(false); setMit(false); } };
    addEventListener('pageshow', h);
    return () => removeEventListener('pageshow', h);
  }, []);

  const geh = (ziel: string, seite: -1 | 1) => {
    if (weg) return;
    if (!schau || ruhig || !regie.current) { location.href = ziel; return; }
    setWeg(true);
    regie.current.tauche(seite, () => { location.href = ziel; });
  };
  const seite = klein ? -1 : 1; // Welches Glas zum Feld „Mitspielen“ gehört
  const blick = (s: -1 | 0 | 1) => () => regie.current?.blick(s);

  const mitspielen = (
    <form
      className="glas"
      key="mit"
      onPointerEnter={blick(seite)} onPointerLeave={blick(0)} onFocus={blick(seite)} onBlur={blick(0)}
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length !== 4) return;
        setMit(true);
        geh(raumPfad(code), seite);
      }}
    >
      <label htmlFor="code">{falsch ? 'Der Code hat vier Buchstaben' : 'Code vom großen Bildschirm'}</label>
      <div className="reihe">
        <input
          id="code" className="code" value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCD"
          onChange={(e) => {
            const neu = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
            if (neu.length > code.length) regie.current?.puls();
            setCode(neu);
          }}
        />
        <button className="taste" disabled={code.length !== 4}>Beitreten</button>
      </div>
    </form>
  );
  const eroeffnen = (
    <div className="glas" key="auf" onPointerEnter={blick(-seite as -1 | 1)} onPointerLeave={blick(0)} onFocus={blick(-seite as -1 | 1)} onBlur={blick(0)}>
      <p>Für Laptop oder TV, dort läuft die Musik</p>
      <a
        className="taste" href={HOST}
        onClick={(e: MouseEvent) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
          e.preventDefault();
          geh(HOST, -seite as -1 | 1);
        }}
      >
        Raum öffnen
      </a>
    </div>
  );
  return (
    <main className={`start ${schau ? 'schau' : ''} ${da ? 'da' : ''} ${weg ? 'weg' : ''}`}>
      {schau && <canvas ref={leinwand} aria-hidden="true" />}
      {schau ? <div className="platz3d" ref={rahmen} /> : <Brille dreht />}
      <h1 className={schau ? 'nurlaut' : 'logo'}>Hitster</h1>
      <p className="motto">Song hören, Jahr einordnen, Karten sammeln</p>
      <div className="zwei">{klein ? [mitspielen, eroeffnen] : [eroeffnen, mitspielen]}</div>
      {!klein && <Klang musik={musik} />}
    </main>
  );
}
