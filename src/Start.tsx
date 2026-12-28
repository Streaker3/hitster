import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Klang, Platte } from './Teile';
import { merkeFlug } from './flug';
import { useLobbymusik } from './lobbymusik';
import { HOST, raumPfad } from './weg';
import hoch from './bild/platten_hoch.webp';
import quer from './bild/platten_quer.webp';

/** Das Plakat in zwei Zuschnitten. Die Platten sitzen genau auf den gedruckten Gläsern und drehen sich. */
const PLAKAT = {
  quer: { bild: quer, w: 1672, h: 941, glaeser: [[978.5, 271.500, 84], [1330.5, 245, 87.5]], lage: 'xMaxYMin slice' },
  hoch: { bild: hoch, w: 790, h: 1700, glaeser: [[226.5, 1030.5, 84], [578.5, 1004, 87.5]], lage: 'xMidYMax slice' },
} as const;
const breit = matchMedia('(min-aspect-ratio: 5/4)');

export function Start({ falsch }: { falsch?: string }) {
  const [code, setCode] = useState((falsch ?? '').replace(/[^A-Z]/g, '').slice(0, 4));
  const [klein] = useState(() => matchMedia('(max-width: 640px)').matches);
  const [ruhig] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [istQuer, setQuer] = useState(breit.matches);
  /** Welche Platte schneller dreht: die zum Feld unter dem Zeiger */
  const [schnell, setSchnell] = useState(0);
  const [weg, setWeg] = useState(0);
  // Nur auf großen Bildschirmen. Wer mitspielt, hört die Musik von dort.
  const [mit, setMit] = useState(false);
  const musik = useLobbymusik(!klein && !mit);
  const plakat = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const h = () => setQuer(breit.matches);
    breit.addEventListener('change', h);
    return () => breit.removeEventListener('change', h);
  }, []);
  // Zurück-Taste: Die Seite kommt aus dem Speicher und soll wieder bedienbar sein
  useEffect(() => {
    const h = (e: PageTransitionEvent) => { if (e.persisted) { setWeg(0); setMit(false); } };
    addEventListener('pageshow', h);
    return () => removeEventListener('pageshow', h);
  }, []);

  /** Fährt in die Platte hinein, durch das Loch in ihrer Mitte. Dahinter geht es in flug.ts weiter. */
  const geh = (ziel: string, seite: number) => {
    if (weg) return;
    const glas = plakat.current?.querySelectorAll('.glasplatte')[seite < 0 ? 0 : 1]?.getBoundingClientRect();
    if (ruhig || !glas) { location.href = ziel; return; }
    plakat.current!.style.transformOrigin = `${glas.x + glas.width / 2}px ${glas.y + glas.height / 2}px`;
    setWeg(seite);
    setTimeout(() => { merkeFlug(); location.href = ziel; }, 760);
  };
  const seite = klein ? -1 : 1; // Welches Glas zum Feld „Mitspielen“ gehört
  const blick = (s: number) => ({ onPointerEnter: () => setSchnell(s), onPointerLeave: () => setSchnell(0), onFocus: () => setSchnell(s), onBlur: () => setSchnell(0) });

  const mitspielen = (
    <form
      className="glas"
      key="mit"
      {...blick(seite)}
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
            setCode(neu);
          }}
        />
        <button className="taste" disabled={code.length !== 4}>Beitreten</button>
      </div>
    </form>
  );
  const eroeffnen = (
    <div className="glas" key="auf" {...blick(-seite)}>
      <p>Für Laptop oder TV, dort läuft die Musik</p>
      <a
        className="taste" href={HOST}
        onClick={(e: MouseEvent) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
          e.preventDefault();
          geh(HOST, -seite);
        }}
      >
        Raum öffnen
      </a>
    </div>
  );
  const motto = <p className="motto">Song hören, Jahr einordnen, Karten sammeln</p>;
  const klang = !klein && <Klang musik={musik} />;
  const p = PLAKAT[istQuer ? 'quer' : 'hoch'];
  return (
    <main className={`start ${weg ? 'weg' : ''}`}>
      <svg ref={plakat} className="plakat" viewBox={`0 0 ${p.w} ${p.h}`} preserveAspectRatio={p.lage} aria-hidden="true">
        <image href={p.bild} width={p.w} height={p.h} />
        {p.glaeser.map(([cx, cy, r], i) => (
          <g key={i} transform={`translate(${cx} ${cy})`} className={`glasplatte ${schnell === (i ? 1 : -1) ? 'schnell' : ''}`} style={{ '--f': i ? '#7a5597' : '#e8622f' } as React.CSSProperties}><Platte r={r} /></g>
        ))}
      </svg>
      <header>
        <h1 aria-label="Hitster">{[...'Hitster'].map((b, i) => <span key={i} aria-hidden="true" style={{ animationDelay: `${0.1 + i * 0.06}s` }}>{b}</span>)}</h1>
        {!istQuer && motto}
        {!istQuer && klang}
      </header>
      <div className="zwei">{istQuer && motto}{klein ? [mitspielen, eroeffnen] : [eroeffnen, mitspielen]}</div>
      {istQuer && klang}
    </main>
  );
}
