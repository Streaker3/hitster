import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Karte, SpielerSicht, Stand } from '../shared/typen';
import { REGELN } from '../shared/typen';
import { ORANGE, SENF, LILA, auf, pass } from './malen';
import { BRILLE } from './wand';
import { OHNE_SERVER } from './weg';

/** Spielerfarbe als CSS-Variablen: --f ist die Fläche, --auf die Schrift darauf */
export const farbig = (f: string) => ({ '--f': f, '--auf': auf(f) }) as CSSProperties;

/** Jedes Jahrzehnt hat seine Hülle */
const HUELLEN = [SENF, ORANGE, LILA, '#2c5f9e', '#dd7f9b', '#7b4a32', '#4b5570'];
export const huelle = (jahr: number) => {
  const f = HUELLEN[Math.min(HUELLEN.length - 1, Math.max(0, Math.floor((jahr - 1960) / 10)))]!;
  return { '--d': f, '--da': auf(f) } as CSSProperties;
};

/** Eine Schallplatte. Die Rillen haben Lücken, sonst sähe man nicht, dass sie sich dreht. */
export const Platte = ({ r }: { r: number }) => (
  <g className="platte">
    <circle r={r} className="vinyl" />
    {[0.84, 0.71, 0.58].map((k, i) => <circle key={k} r={r * k} className="rille" pathLength={100} strokeDasharray={['38 6 50 6', '20 5 69 6', '55 7 30 8'][i]} strokeWidth={r * 0.026} />)}
    <circle r={r * 0.4} className="etikett" />
    <path d={`M${-r * 0.2} ${-r * 0.17} H${r * 0.2} M${-r * 0.12} ${r * 0.2} H${r * 0.12}`} className="etikettstrich" strokeWidth={r * 0.055} />
    <circle r={r * 0.07} className="loch" />
  </g>
);

/** Das Markenzeichen: eine Hornbrille, deren Gläser zwei Schallplatten sind */
export const Brille = ({ dreht = false, klasse = '' }: { dreht?: boolean; klasse?: string }) => (
  <svg viewBox="-450 -210 900 400" className={`brille ${dreht ? 'dreht' : ''} ${klasse}`} aria-hidden="true">
    <path d={BRILLE} fillRule="evenodd" className="rahmen" />
    {[-205, 205].map((cx) => <g key={cx} transform={`translate(${cx} 0)`}><circle r={153} className="ring" /><Platte r={139} /></g>)}
  </svg>
);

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

/** Play oder Pause */
export const Spielzeichen = ({ laeuft }: { laeuft: boolean }) => (
  <svg viewBox="0 0 24 24" className="spielzeichen" aria-hidden="true"><path d={laeuft ? 'M6 4h4.500v16H6zM13.500 4H18v16h-4.500z' : 'M7 3.500v17L20.500 12z'} /></svg>
);

/** Song am Ende abspielen. Läuft er schon, hält derselbe Druck ihn an. `alle`: Danach geht es mit der Liste aller Songs weiter. */
export const spieleLied = (stand: Stand, tu: (name: string, daten: object) => unknown, wer: 'host' | 'spieler', id: string, alle: boolean) =>
  void (id === stand.siegerlied ? tu(`${wer}:ruhe`, { an: !stand.liedAus }) : tu(`${wer}:lied`, { id, alle }));

/** Alle Songs der Runde zum Nachhören. Die Brille zeigt, wer die Karte bekommen hat. */
export function Songliste({ stand, tu, wer }: { stand: Stand; tu: (name: string, daten: object) => unknown; wer: 'host' | 'spieler' }) {
  const el = useRef<HTMLOListElement>(null);
  // In Klammern: Neuere Browser geben hier ein Promise zurück, das React für das Aufräumen hielte
  useEffect(() => { void el.current?.querySelector('.laeuft')?.scrollIntoView({ block: 'center' }); }, []);
  return (
    <ol className="songliste" ref={el}>
      {stand.verlauf.map((k, i) => {
        const hat = stand.spieler.find((s) => s.karten.some((x) => x.id === k.id)), da = k.id === stand.siegerlied, laeuft = da && !stand.liedAus;
        return (
          <li key={k.id} className={da ? 'laeuft' : ''}>
            <button aria-label={`${k.titel} von ${k.interpret} ${laeuft ? 'anhalten' : 'abspielen'}`} onClick={() => spieleLied(stand, tu, wer, k.id, true)}>
              <span className="nr">{i + 1}</span>
              <b style={huelle(k.jahr)}>{k.jahr}</b>
              <span className="text"><i>{k.titel}</i><small>{k.interpret}</small></span>
              {hat ? <span className="hat" style={farbig(hat.farbe)} title={hat.name}><Brille /></span> : <span />}
              <span className="rund"><Spielzeichen laeuft={laeuft} /></span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Schalter für die Lobbymusik, auf Wunsch mit Regler */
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
    </div>
  );
}
