import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import type { Karte, SpielerSicht, Stand } from '../shared/typen';
import { REGELN } from '../shared/typen';
import { hell, pass } from './malen';
import { BRILLE } from './wand';
import { OHNE_SERVER } from './weg';

/** Spielerfarbe als CSS-Variablen. Helle Farben werden als Fläche dunkler, damit weiße Schrift lesbar bleibt. */
export const farbig = (f: string) => ({ '--f': f, '--satt': hell(f) > 0.5 ? '62%' : '84%' }) as CSSProperties;

/** Das Markenzeichen: eine Hornbrille, deren Gläser zwei Schallplatten sind */
export function Brille({ dreht = false, klasse = '' }: { dreht?: boolean; klasse?: string }) {
  const id = useId();
  return (
    <svg viewBox="-450 -210 900 400" className={`brille ${dreht ? 'dreht' : ''} ${klasse}`} aria-hidden="true">
      {[-205, 205].map((cx) => (
        <g key={cx} transform={`translate(${cx} 0)`}>
          <g className="platte">
            <circle r={152} className="vinyl" />
            {[132, 114, 96, 78].map((r) => <circle key={r} r={r} className="rille" />)}
            <circle r={56} className="etikett" />
            <path d="M-30 -14 H30 M-18 14 H18" className="etikettstrich" />
            <circle r={9} className="loch" />
          </g>
          <path d="M-92 -92 A130 130 0 0 1 -20 -128 M92 92 A130 130 0 0 1 20 128" className="glanz" />
        </g>
      ))}
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="oben" /><stop offset=".2" stopColor="#1c1833" /><stop offset=".65" stopColor="#0a0913" /><stop offset="1" className="unten" />
        </linearGradient>
      </defs>
      <path d={BRILLE} fillRule="evenodd" className="rahmen" fill={`url(#${id})`} />
      <path d="M-385 -172 Q-250 -186 -110 -166 M385 -172 Q250 -186 110 -166" className="lichtkante" />
    </svg>
  );
}

/** Text, der garantiert in seine Breite passt. h und w in der Einheit des Elternelements (em oder px) */
export function Passt({ text, h, w, einheit = 'px', klasse = '' }: { text: string; h: number; w: number; einheit?: string; klasse?: string }) {
  return <span className={`passt ${klasse}`} style={{ fontSize: `${(pass(text, h * 0.712, w) / 0.712).toFixed(2)}${einheit}` }}>{text}</span>;
}

/** Hakt es auf der Webseite, kommt nach einer Weile ein Tipp. */
export function DauertLange({ handy = false }: { handy?: boolean }) {
  const [lange, setLange] = useState(false);
  useEffect(() => {
    if (!OHNE_SERVER) return;
    const t = setTimeout(() => setLange(true), 12_000);
    return () => clearTimeout(t);
  }, []);
  if (!lange) return null;
  return <p role="status">{handy ? 'Es dauert länger als sonst. Ist der große Bildschirm noch offen, und hat dein Handy Internet?' : 'Es dauert länger als sonst. Prüf die Internetverbindung.'}</p>;
}

export function Chips({ n }: { n: number }) {
  return (
    <span className="chips" role="img" aria-label={`${n} ${n === 1 ? 'Chip' : 'Chips'}`}>
      {Array.from({ length: REGELN.maxChips }, (_, i) => <i key={i} className={i < n ? 'an' : ''} />)}
    </span>
  );
}

export const lueckenName = (karten: Karte[], i: number) =>
  i === 0 ? `Vor ${karten[0]!.jahr}` : i === karten.length ? `Nach ${karten[i - 1]!.jahr}` : karten[i - 1]!.jahr === karten[i]!.jahr ? `Mitten in ${karten[i]!.jahr}` : `Zwischen ${karten[i - 1]!.jahr} und ${karten[i]!.jahr}`;

export const nameVon = (stand: Stand, id: string | null) => stand.spieler.find((s) => s.id === id)?.name ?? 'Jemand';
const reihe = (n: string[]) => (n.length < 2 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} und ${n.at(-1)}`);

/** Was die Auflösung für mich bedeutet. Ohne ichId aus Sicht des großen Bildschirms. */
export function ausgang(stand: Stand, ichId?: string): { kopf: string; satz: string; gut: boolean } {
  const a = stand.aufloesung!;
  const ich = a.aktiv === ichId;
  const aktiv = nameVon(stand, a.aktiv);
  const eingesprochen = a.einsprueche.some((e) => e.spieler === ichId);
  // Bei gleichen Jahren passen mehrere Lücken. Dann zählt nur, wer zuerst gelegt hat.
  const zuSpaet = a.gewinner !== ichId && a.einsprueche.some((e) => e.spieler === ichId && e.richtig);
  if (a.richtig) {
    if (ich) return { gut: true, kopf: 'Richtig!', satz: 'Du behältst die Karte.' };
    if (zuSpaet) return { gut: false, kopf: 'Zu spät!', satz: `Deine Lücke passt auch, aber ${aktiv} hat zuerst gelegt und behält die Karte. Dein Chip ist weg.` };
    if (eingesprochen) return { gut: false, kopf: 'Daneben!', satz: `${aktiv} lag richtig. Dein Chip ist weg.` };
    return { gut: true, kopf: 'Richtig!', satz: a.einsprueche.some((e) => e.richtig) ? `${aktiv} war zuerst da und behält die Karte.` : `${aktiv} behält die Karte.` };
  }
  if (a.gewinner) {
    if (a.gewinner === ichId) return { gut: true, kopf: 'Geschnappt!', satz: 'Dein Einspruch stimmt, die Karte gehört dir.' };
    if (zuSpaet) return { gut: false, kopf: 'Zu spät!', satz: `Deine Lücke passt auch, aber ${nameVon(stand, a.gewinner)} war schneller. Dein Chip ist weg.` };
    return { gut: !ichId, kopf: ichId ? 'Falsch!' : 'Geschnappt!', satz: `${nameVon(stand, a.gewinner)} schnappt sich die Karte.` };
  }
  const kopf = a.luecke === null ? 'Zeit um!' : 'Falsch!';
  const n = a.einsprueche.length;
  if (!n) return { gut: false, kopf, satz: a.luecke === null ? 'Keine Lücke gewählt, die Karte fliegt raus.' : 'Die Karte fliegt raus.' };
  if (n === 1 && eingesprochen) return { gut: false, kopf, satz: 'Auch dein Einspruch lag daneben. Die Karte fliegt raus.' };
  const andere = [...a.einsprueche.filter((e) => e.spieler !== ichId).map((e) => nameVon(stand, e.spieler)), ...(eingesprochen ? ['dir'] : [])];
  return { gut: false, kopf, satz: `${n === 1 ? 'Auch der Einspruch' : 'Auch die Einsprüche'} von ${reihe(andere)} ${n === 1 ? 'lag' : 'lagen'} daneben. Die Karte fliegt raus.` };
}

export function TippErgebnis({ stand }: { stand: Stand }) {
  const { text, chipBekommen, aktiv } = stand.aufloesung!;
  if (!text.titel && !text.interpret) return null;
  const teil = (was: string, eingabe: string, ok: boolean) => (
    <span className={ok ? 'ok' : 'nix'}>
      <b>{ok ? '✓' : '✗'}</b> <i>{eingabe || `Kein ${was}`}</i>
    </span>
  );
  return (
    <div className="tippergebnis">
      <em>{nameVon(stand, aktiv)} tippte</em>
      {teil('Titel', text.titel, text.titelOk)}
      {teil('Interpret', text.interpret, text.interpretOk)}
      {(stand.chipLeicht ? text.titelOk || text.interpretOk : text.titelOk && text.interpretOk) && <strong>{chipBekommen ? '+1 Chip' : `Schon ${REGELN.maxChips} Chips`}</strong>}
    </div>
  );
}

export const rangfolge = (stand: Stand): SpielerSicht[] =>
  [...stand.spieler].sort((a, b) => Number(stand.sieger.includes(b.id)) - Number(stand.sieger.includes(a.id)) || b.karten.length - a.karten.length || b.chips - a.chips);

/** Schalter für die Lobbymusik, auf Wunsch mit Regler. Der Künstler muss genannt werden, das verlangt die Lizenz. */
export function Klang({ musik, laut, setLaut }: { musik: { ein: boolean; gesperrt: boolean; stelleUm: () => void }; laut?: number; setLaut?: (n: number) => void }) {
  // Der Klick, der den Ton erst freigibt, soll ihn nicht gleich wieder ausschalten
  const warZu = useRef(false);
  const merk = () => { warZu.current = musik.ein && musik.gesperrt; };
  return (
    <div className="klang">
      <button aria-pressed={musik.ein} onPointerDown={merk} onKeyDown={merk} onClick={() => { if (!warZu.current) musik.stelleUm(); warZu.current = false; }}>
        {!musik.ein ? 'Musik aus' : musik.gesperrt ? 'Musik starten' : 'Musik an'}
      </button>
      {setLaut && <input type="range" aria-label="Lautstärke" min={0} max={1} step={0.05} value={laut} onChange={(e) => setLaut(Number(e.target.value))} onPointerUp={(e) => e.currentTarget.blur()} />}
      <a href="https://www.silvermansound.com" target="_blank" rel="noreferrer" title="Lizenz: CC BY 4.0, gekürzt">Musik: Groovy Funky Disco von Shane Ivers, silvermansound.com</a>
    </div>
  );
}
