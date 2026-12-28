import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection } from '@dnd-kit/core';
import { FARBEN, REGELN, type Karte, type Stand } from '../shared/typen';
import { alsUhr, hartnaeckig, merke, useNetz, useRest, type Sende } from './netz';
import { aufgedeckt, phasenZeit, vorDerAufloesung } from './bilanz';
import { Brille, Chips, DauertLange, Passt, Songliste, TippErgebnis, ausgang, farbig, huelle, lueckenName, rangfolge } from './Teile';
import { kl, mi } from './malen';
import { START } from './weg';

type Platz = { code: string; id: string; token: string };
type Tu = (name: string, daten?: object, gilt?: () => boolean) => Promise<boolean>;

/** Kennung dieses Handys. Geht die Antwort beim Beitritt verloren, erkennt der Server es daran wieder. */
const kennung = merke.lies<string>('hipster-kennung') ?? [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
merke.setze('hipster-kennung', kennung);

export function Handy({ code }: { code: string }) {
  const ort = `hipster-platz-${code}`;
  const [lage, setLage] = useState<'laedt' | 'beitritt' | 'drin' | 'kein-raum'>('laedt');
  const [vergeben, setVergeben] = useState<string[]>([]);
  const [fehler, setFehler] = useState('');
  const [wahl, setWahl] = useState<string | null>(null);
  const lauf = useRef(0);
  const { stand, empfangen, verbunden, raus, sende } = useNetz(async (sende) => {
    const nr = ++lauf.current;
    const gilt = () => nr === lauf.current;
    const platz = merke.lies<Platz>(ort);
    if (platz) {
      const a = await hartnaeckig<Platz>(sende, 'spieler:zurueck', { ...platz, holen: merke.lies('hipster-holen') }, gilt);
      if (!gilt()) return;
      merke.setze('hipster-holen', null);
      if (a.ok) return setLage('drin');
    }
    const r = await hartnaeckig<{ farben: string[] }>(sende, 'raum:pruefen', { code }, gilt);
    if (!gilt()) return;
    if (r.ok) setVergeben(r.farben);
    setLage(r.ok ? 'beitritt' : 'kein-raum');
  });

  useEffect(() => {
    if (!fehler) return;
    const t = setTimeout(() => setFehler(''), 4000);
    return () => clearTimeout(t);
  }, [fehler]);

  // Mit `gilt` wird im Funkloch weiter versucht, solange die Aktion noch Sinn hat
  const tu: Tu = async (name, daten, gilt) => {
    const a = gilt ? await hartnaeckig(sende, name, daten, gilt) : await sende(name, daten);
    if (!a.ok) setFehler(a.fehler);
    return a.ok;
  };

  const beitreten = async (name: string, farbe: string) => {
    const a = await sende<Platz>('spieler:beitreten', { code, name, farbe, kennung });
    if (!a.ok) return setFehler(a.fehler);
    merke.setze(ort, { code: a.code, id: a.id, token: a.token });
    merke.setze('hipster-name', name);
    setLage('drin');
  };

  const ich = stand?.spieler.find((s) => s.id === stand.ich?.id);
  const drin = lage === 'drin' && stand && ich;
  let inhalt;
  if (raus)
    inhalt = (
      <main className="mitte">
        <h1>{raus === 'entfernt' ? 'Du bist raus' : 'Woanders offen'}</h1>
        <p>{raus === 'entfernt' ? 'Du wurdest am großen Bildschirm entfernt.' : 'Dein Platz läuft in einem anderen Tab oder Handy.'}</p>
        <button className="taste" onClick={() => { merke.setze('hipster-holen', true); location.reload(); }}>{raus === 'entfernt' ? 'Neu beitreten' : 'Hier weiterspielen'}</button>
      </main>
    );
  else if (lage === 'kein-raum') inhalt = <main className="mitte"><h1>Raum {code} gibt es nicht</h1><p>Prüf den Code auf dem großen Bildschirm.</p><a className="taste" href={START}>Code neu eingeben</a></main>;
  else if (lage === 'beitritt') inhalt = <Beitritt vergeben={vergeben} beitreten={beitreten} code={code} zeige={setWahl} />;
  else if (!drin) inhalt = <main className="mitte"><Brille dreht /><p>Verbinde …</p><DauertLange handy /></main>;
  else inhalt = <Spielen stand={stand} empfangen={empfangen} verbunden={verbunden} tu={tu} sende={sende} />;

  return (
    <div className="handy" style={farbig(ich?.farbe ?? wahl ?? '#e8582c')}>
      {inhalt}
      {!verbunden && !raus && lage !== 'laedt' && <p className="meldung" role="status">Keine Verbindung …</p>}
      {fehler && verbunden && <button className="meldung" role="alert" onClick={() => setFehler('')}>{fehler}</button>}
    </div>
  );
}

function FarbWahl({ farbe, vergeben, waehle }: { farbe: string; vergeben: string[]; waehle: (f: string) => void }) {
  return (
    <div className="farben" role="group" aria-label="Deine Brille">
      {FARBEN.map((f, i) => (
        <button key={f} type="button" style={farbig(f)} className={f === farbe ? 'an' : ''} disabled={vergeben.includes(f) && f !== farbe} aria-pressed={f === farbe} aria-label={`Farbe ${i + 1}`} onClick={() => waehle(f)}>
          <Brille />
        </button>
      ))}
    </div>
  );
}

function Beitritt({ vergeben, beitreten, code, zeige }: { vergeben: string[]; zeige: (f: string) => void; beitreten: (name: string, farbe: string) => Promise<void>; code: string }) {
  const [name, setName] = useState((merke.lies<string>('hipster-name') ?? '').slice(0, REGELN.maxName));
  const [farbe, setFarbe] = useState<string>(FARBEN.find((f) => !vergeben.includes(f)) ?? FARBEN[0]);
  const [laeuft, setLaeuft] = useState(false);
  useEffect(() => zeige(farbe), [farbe, zeige]);
  return (
    <main className="beitreten">
      <div className="led kopfzeile"><span>Hitster</span><span>Raum {code}</span></div>
      <form onSubmit={async (e) => { e.preventDefault(); setLaeuft(true); await beitreten(name.trim(), farbe); setLaeuft(false); }}>
        <label htmlFor="name">Dein Name oder Teamname</label>
        <input id="name" value={name} maxLength={REGELN.maxName} onChange={(e) => setName(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
        <span className="beschriftung">Deine Brille</span>
        <FarbWahl farbe={farbe} vergeben={vergeben} waehle={setFarbe} />
        <button className="taste gross" disabled={!name.trim() || laeuft}>Mitspielen</button>
      </form>
    </main>
  );
}

function Spielen({ stand, empfangen, verbunden, tu, sende }: { stand: Stand; empfangen: number; verbunden: boolean; tu: Tu; sende: Sende }) {
  const ichId = stand.ich!.id;
  const ich = stand.spieler.find((s) => s.id === ichId)!;
  const dran = stand.aktiv === ichId;
  useEffect(() => {
    if (dran && stand.phase === 'HOEREN') navigator.vibrate?.(120);
    if (!dran && stand.phase === 'EINSPRUCH') navigator.vibrate?.([60, 60, 60]);
  }, [dran, stand.nr, stand.phase]);
  const [songs, setSongs] = useState(false);
  useEffect(() => { if (stand.phase !== 'ENDE') setSongs(false); }, [stand.phase]);
  const ton = <TonKnopf stand={stand} tu={tu} />;

  if (stand.phase === 'LOBBY')
    return (
      <main className="wartet">
        <div className="ecke">{ton}</div>
        <Brille dreht />
        <Begruessung name={ich.name} tu={tu} />
        <p>{stand.spieler.length === 1 ? 'Noch bist du allein.' : `Ihr seid zu ${['', '', 'zweit', 'dritt', 'viert', 'fünft', 'sechst', 'siebt', 'acht'][stand.spieler.length]}.`} Gleich geht es los.</p>
        <span className="beschriftung">Deine Brille</span>
        <FarbWahl farbe={ich.farbe} vergeben={stand.spieler.map((s) => s.farbe)} waehle={(farbe) => void tu('spieler:farbe', { farbe })} />
        <Starten fehlen={REGELN.minSpieler - stand.spieler.length} tu={tu} />
      </main>
    );
  if (stand.phase === 'ENDE') {
    const gewonnen = stand.sieger.includes(ichId);
    if (songs)
      return (
        <main className="songs">
          <header><button className="taste grau" onClick={() => setSongs(false)}>Zurück</button><p>Läuft am großen Bildschirm</p>{ton}</header>
          <Songliste stand={stand} tu={tu} wer="spieler" />
        </main>
      );
    return (
      <main className={`wartet ${gewonnen ? 'gewonnen' : ''}`}>
        <div className="ecke">{ton}</div>
        <Brille dreht={gewonnen} />
        <h1 className="led">{gewonnen ? 'Gewonnen!' : 'Vorbei!'}</h1>
        <ol className="rangliste">
          {rangfolge(stand).map((s) => (
            <li key={s.id} className={s.id === ichId ? 'ich' : ''} style={farbig(s.farbe)}><span>{s.name}</span><b>{s.karten.length}</b></li>
          ))}
        </ol>
        {!!stand.verlauf.length && <button className="taste gross" onClick={() => setSongs(true)}>Alle Songs</button>}
        <p>Neue Runde am großen Bildschirm</p>
      </main>
    );
  }
  return (
    <>
      <Kopf stand={stand} empfangen={empfangen} ichId={ichId}>
        <button className="knopf" disabled={!!stand.pause} aria-label="Pause" onClick={() => void tu('spieler:pause', { an: true })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h5v18H5zM14 3h5v18h-5z" /></svg></button>
        {ton}
      </Kopf>
      {stand.phase === 'AUFLOESUNG' ? <Aufgedeckt key={stand.nr} stand={stand} empfangen={empfangen} ichId={ichId} tu={tu} />
        : dran ? <AmZug key={stand.nr} stand={stand} karten={ich.karten} chips={ich.chips} tu={tu} sende={sende} verbunden={verbunden} />
        : <Zuschauen key={stand.nr} stand={stand} ichId={ichId} tu={tu} />}
      {stand.pause && <div className="schleier" role="status"><div className="led"><b>Pause</b><small>{stand.pause === 'ton' ? 'Die Musik lädt nicht' : stand.pause === 'host' ? 'Weiter geht es am großen Bildschirm' : stand.pause === 'leer' ? 'Gleich geht es weiter' : 'Die Zeit steht'}</small>{stand.pause === 'hand' && <button className="taste" onClick={() => void tu('spieler:pause', { an: false })}>Weiterspielen</button>}</div></div>}
    </>
  );
}

/** Überschrift in der Lobby. Der Name lässt sich hier noch ändern. */
const Bleistift = () => (
  <svg viewBox="0 0 34 34" aria-hidden="true">
    <path className="rand" d="M4 30L7 19L22 4L30 12L15 27Z" />
    <path className="holz" d="M4 30L7 19L15 27Z" />
    <path className="lack" d="M7 19L18 8L26 16L15 27Z" />
    <path className="gummi" d="M18 8L22 4L30 12L26 16Z" />
    <path className="mine" d="M4 30L5 26L8 29Z" />
  </svg>
);

function Begruessung({ name, tu }: { name: string; tu: Tu }) {
  const [neu, setNeu] = useState<string | null>(null);
  const [sendet, setSendet] = useState(false);
  if (neu === null)
    return (
      <div className="begruessung">
        <h1 className="led" aria-label={`Du bist drin, ${name}!`}><Passt text={`Du bist drin, ${name}!`} h={0.8} w={6.1} einheit="em" /></h1>
        <button aria-label="Name ändern" onClick={() => setNeu(name)}><Bleistift /></button>
      </div>
    );
  return (
    <form className="umbenennen" onSubmit={async (e) => {
      e.preventDefault();
      setSendet(true);
      const ok = neu.trim() === name || (await tu('spieler:name', { name: neu }));
      setSendet(false);
      if (!ok) return;
      merke.setze('hipster-name', neu.trim());
      setNeu(null);
    }}>
      <input aria-label="Neuer Name" autoFocus value={neu} maxLength={REGELN.maxName} onFocus={(e) => e.target.select()} onChange={(e) => setNeu(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
      <button className="taste grau" disabled={!neu.trim() || sendet}>Fertig</button>
    </form>
  );
}

/** Startet das Spiel für alle, deshalb mit Rückfrage */
function Starten({ fehlen, tu }: { fehlen: number; tu: Tu }) {
  const [sicher, setSicher] = useState(false);
  const [sendet, setSendet] = useState(false);
  if (fehlen > 0 || !sicher) return <button className="taste gross" disabled={fehlen > 0} onClick={() => setSicher(true)}>{fehlen > 0 ? 'Noch 1 Spieler nötig' : 'Spiel starten'}</button>;
  return (
    <div className="sicher" role="group" aria-label="Spiel starten?">
      <p>Wirklich starten? Sind alle da?</p>
      <button className="taste grau" onClick={() => setSicher(false)}>Noch nicht</button>
      <button className="taste" disabled={sendet} onClick={async () => { setSendet(true); if (!(await tu('spieler:start'))) { setSendet(false); setSicher(false); } }}>Ja, los!</button>
    </div>
  );
}

/** Schaltet den Ton am großen Bildschirm aus und an, für alle */
const TonKnopf = ({ stand, tu }: { stand: Stand; tu: Tu }) => (
  <button className="knopf" aria-pressed={stand.stumm} aria-label={stand.stumm ? 'Ton an' : 'Ton aus'} onClick={() => void tu('spieler:stumm', { an: !stand.stumm })}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 8.500h4.500L13 3v18l-6.500-5.500H2z" /><path className="strich" d={stand.stumm ? 'M16.500 9l5.500 6M22 9l-5.500 6' : 'M16.500 8.500q3 3.500 0 7M19.500 5.500q5.500 6.500 0 13'} /></svg>
  </button>
);

/** Zählt mit, bis der große Bildschirm das Ergebnis gezeigt hat */
function useOffen(stand: Stand, empfangen: number) {
  const [, neu] = useState(0);
  const offen = aufgedeckt(stand, empfangen);
  useEffect(() => {
    if (offen || stand.pause) return;
    const t = setTimeout(() => neu((x) => x + 1), REGELN.spannungMs - phasenZeit(stand, empfangen) + 20);
    return () => clearTimeout(t);
  });
  return offen;
}

function Kopf({ stand, empfangen, ichId, children }: { stand: Stand; empfangen: number; ichId: string; children: ReactNode }) {
  const offen = useOffen(stand, empfangen);
  const ich = (offen ? stand.spieler : vorDerAufloesung(stand)).find((s) => s.id === ichId)!;
  const rest = useRest(stand, empfangen);
  const zeigt = rest !== null && (stand.phase === 'PLATZIEREN' || stand.phase === 'EINSPRUCH');
  const knapp = zeigt && rest <= (stand.phase === 'EINSPRUCH' ? 3000 : 5000);
  return (
    <header className="led kopfzeile">
      <span className="wer">
        <Passt text={ich.name} h={0.95} w={5.2} einheit="em" />
        <span className="werte"><span className="punkte" aria-label={`${ich.karten.length} von ${stand.ziel} Karten`}><b>{ich.karten.length}</b>/{stand.ziel}</span><Chips n={ich.chips} /></span>
      </span>
      {zeigt && <span className={`uhr ${knapp ? 'knapp' : ''}`}>{alsUhr(rest)}</span>}
      {children}
    </header>
  );
}

/* ---------- Zeitleiste ---------- */

/** Rahmen um die Zeitleiste: Oben ist früher, unten später. Steht fest, auch wenn die Liste rollt. */
const Achse = ({ children }: { children: ReactNode }) => (
  <div className="achse">
    <p className="frueher">Früher</p>
    {children}
    <p className="spaeter">Später</p>
  </div>
);

/** Beschriftung einer Lücke. Ganz oben und ganz unten steht dabei, was sie bedeutet. */
const Plus = ({ karten, i }: { karten: Karte[]; i: number }) => <>+{(i === 0 || i === karten.length) && <span>{lueckenName(karten, i)}</span>}</>;

function Streifen({ karte, art = '' }: { karte: Karte; art?: string }) {
  return (
    <div className={`streifen ${art}`} style={huelle(karte.jahr)}>
      <b>{karte.jahr}</b>
      <span><i>{karte.titel}</i><small>{karte.interpret}</small></span>
    </div>
  );
}

/** Die verdeckte Karte: ein Metallgriff mit Plattenbrille */
const Griff = () => (
  <div className="griff"><Brille /></div>
);

function Ziehkarte() {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: 'karte' });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} tabIndex={-1} className={`ziehkarte ${isDragging ? 'unterwegs' : ''}`} aria-label="Verdeckte Karte">
      <Griff />
    </div>
  );
}

function Luecke({ i, karten, gewaehlt, waehle }: { i: number; karten: Karte[]; gewaehlt: boolean; waehle: (i: number) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: i });
  return (
    <div ref={setNodeRef} data-luecke={i} className={`luecke ${gewaehlt ? 'voll' : ''} ${isOver ? 'drueber' : ''}`}>
      {gewaehlt ? <Ziehkarte /> : <button onClick={() => waehle(i)} aria-label={`Hier ablegen: ${lueckenName(karten, i)}`}><Plus karten={karten} i={i} /></button>}
    </div>
  );
}

/** Nächste Lücke zum Finger, aber nur innerhalb der Liste samt „Früher“ und „Später“. Daneben losgelassen heißt: nichts ändern. */
const trifft = (liste: () => HTMLElement | null): CollisionDetection => ({ pointerCoordinates: p, droppableContainers }) => {
  const r = liste()?.parentElement!.getBoundingClientRect();
  if (!p || !r || p.y < r.top - 8 || p.y > r.bottom + 4 || p.x < r.left - 20 || p.x > r.right + 20) return [];
  let beste: { id: number; weit: number } | null = null;
  for (const el of liste()!.querySelectorAll<HTMLElement>('[data-luecke]')) {
    const q = el.getBoundingClientRect(), weit = Math.abs((q.top + q.bottom) / 2 - p.y);
    if (!beste || weit < beste.weit) beste = { id: Number(el.dataset.luecke), weit };
  }
  const c = beste && droppableContainers.find((d) => d.id === beste.id);
  return c ? [{ id: c.id, data: { droppableContainer: c } }] : [];
};

const zurGelegten = (liste: HTMLElement | null) => liste?.querySelector('.voll')?.scrollIntoView({ block: 'center', behavior: 'smooth' });

/* ---------- Am Zug ---------- */

function AmZug({ stand, karten, chips, tu, sende, verbunden }: { stand: Stand; karten: Karte[]; chips: number; tu: Tu; sende: Sende; verbunden: boolean }) {
  const [luecke, setLuecke] = useState<number | null>(stand.luecke);
  const [titel, setTitel] = useState(stand.ich!.titel);
  const [interpret, setInterpret] = useState(stand.ich!.interpret);
  const [zieht, setZieht] = useState(false);
  const [sendet, setSendet] = useState(false);
  const liste = useRef<HTMLDivElement>(null);
  const schwebt = useRef<HTMLDivElement>(null);
  /** Breite der Karte unten in der Ablage */
  const schmal = useRef(180);
  const [kollision] = useState(() => trifft(() => liste.current));
  const sensoren = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const frei = (stand.phase === 'PLATZIEREN' || stand.phase === 'HOEREN') && !stand.pause;
  const nr = stand.nr;

  const waehle = (i: number) => {
    if (!frei) return;
    setLuecke(i);
    navigator.vibrate?.(15);
    void sende('zug:entwurf', { nr, luecke: i });
  };
  // Laufend sichern, damit alles auch zählt, wenn die Zeit abläuft. Nach einem Funkloch noch mal komplett.
  const entwurf = useRef({ luecke, titel, interpret });
  entwurf.current = { luecke, titel, interpret };
  const schicke = useCallback(() => {
    const { luecke, ...text } = entwurf.current;
    void sende('zug:entwurf', { nr, ...text, ...(luecke === null ? {} : { luecke }) });
  }, [nr, sende]);
  const erstes = useRef(true);
  useEffect(() => {
    if (erstes.current) { erstes.current = false; return; }
    const t = setTimeout(schicke, 250);
    return () => clearTimeout(t);
  }, [titel, interpret, verbunden, stand.pause, schicke]);
  // Beim Neuladen oder Wegwischen sofort sichern, nicht erst nach der Tipppause
  useEffect(() => {
    addEventListener('pagehide', schicke);
    return () => removeEventListener('pagehide', schicke);
  }, [schicke]);

  useEffect(() => { if (entwurf.current.luecke !== null) zurGelegten(liste.current); }, []);

  /* Eigenes, ruhiges Mitrollen: erst wenn der Finger kurz am Rand der Liste bleibt.
     Und je näher die Karte der Liste kommt, desto breiter wird sie, bis sie genau hineinpasst. */
  useEffect(() => {
    if (!zieht) return;
    let gross = entwurf.current.luecke === null ? 0 : 1;
    let y = -1, seit = 0, bild = 0, letzt = performance.now();
    const merk = (e: PointerEvent) => { y = e.clientY; };
    const roll = () => {
      bild = requestAnimationFrame(roll);
      const el = liste.current, jetzt = performance.now(), dt = jetzt - letzt;
      letzt = jetzt;
      const karte = schwebt.current, griff = karte?.firstElementChild as HTMLElement | null, vorbild = el?.querySelector('.streifen')?.getBoundingClientRect();
      if (el && karte && griff && vorbild) {
        const k = karte.getBoundingClientRect(), unten = el.getBoundingClientRect().bottom, e = vorbild.height / 48;
        const ziel = kl((unten + 50 * e - (k.top + k.bottom) / 2) / (110 * e));
        gross += (ziel - gross) * Math.min(1, dt / 70);
        griff.style.width = `${mi(schmal.current, vorbild.width, gross)}px`;
        griff.style.left = `${mi((k.width - schmal.current) / 2, vorbild.left - k.left, gross)}px`;
      }
      if (!el || y < 0) return;
      const r = el.getBoundingClientRect(), a = el.parentElement!.getBoundingClientRect();
      const richtung = y > a.top - 8 && y < r.top + 44 ? -1 : y < a.bottom + 4 && y > r.bottom - 44 ? 1 : 0;
      seit = richtung ? seit + dt : 0;
      if (seit > 250) el.scrollTop += richtung * dt * 0.28;
    };
    addEventListener('pointermove', merk);
    roll();
    return () => { removeEventListener('pointermove', merk); cancelAnimationFrame(bild); };
  }, [zieht]);

  if (stand.phase === 'EINSPRUCH')
    return (
      <main className="zug">
        <p className="led ansage">Liegt! Einsprüche?</p>
        <Liste karten={karten} stand={stand} />
      </main>
    );

  const absenden = async (name: string, daten: object) => {
    setSendet(true);
    await tu(name, daten);
    setSendet(false);
  };
  const darfHandeln = stand.phase === 'PLATZIEREN' && !stand.pause && !sendet;
  return (
    <DndContext
      sensors={sensoren}
      collisionDetection={kollision}
      autoScroll={false}
      onDragStart={() => { schmal.current = document.querySelector('.ablage .griff')?.getBoundingClientRect().width ?? liste.current!.clientWidth / 2; setZieht(true); }}
      onDragCancel={() => setZieht(false)}
      onDragEnd={(e) => { setZieht(false); if (e.over) waehle(Number(e.over.id)); }}
    >
      <main className="zug">
        <p className="led ansage">{luecke !== null ? lueckenName(karten, luecke) : stand.phase === 'HOEREN' ? 'Du bist dran! Hör hin' : 'Wohin damit?'}</p>
        <Achse><div className={`senkrecht ${zieht ? 'zieht' : ''}`} ref={liste}>
          {karten.map((k, i) => (
            <div key={k.id}>
              <Luecke i={i} karten={karten} gewaehlt={luecke === i} waehle={waehle} />
              <Streifen karte={k} />
            </div>
          ))}
          <Luecke i={karten.length} karten={karten} gewaehlt={luecke === karten.length} waehle={waehle} />
        </div></Achse>
        <div className="pult">
          {luecke === null && <div className="ablage"><Ziehkarte /><span>Zieh die Karte hoch<br />oder tipp auf +</span></div>}
          <div className="tipp">
            <input value={titel} onChange={(e) => setTitel(e.target.value)} placeholder="Titel" aria-label="Titel" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={80} enterKeyHint="done" onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
            <input value={interpret} onChange={(e) => setInterpret(e.target.value)} placeholder="Interpret" aria-label="Interpret" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={80} enterKeyHint="done" onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          </div>
          <small className="bonus">{stand.chipLeicht ? 'Titel oder Interpret richtig' : 'Beides richtig'}: +1 Chip</small>
          <div className="knoepfe">
            <button className="taste grau" disabled={!darfHandeln || chips < 1} onClick={() => void absenden('zug:ueberspringen', { nr })}>Überspringen<small>1 Chip</small></button>
            <button className="taste" disabled={!darfHandeln || luecke === null} onClick={() => void absenden('zug:bestaetigen', { nr, luecke, titel, interpret })}>Bestätigen</button>
          </div>
        </div>
      </main>
      <DragOverlay dropAnimation={null}>{zieht ? <div ref={schwebt} className="schwebt"><Griff /></div> : null}</DragOverlay>
    </DndContext>
  );
}

/* ---------- Zuschauen ---------- */

/** Zeitleiste zum Ansehen, auf Wunsch mit wählbaren Lücken */
function Liste({ karten, stand, waehle, zeige }: { karten: Karte[]; stand: Stand | null; waehle?: (i: number) => void; zeige?: unknown }) {
  const el = useRef<HTMLDivElement>(null);
  const luecke = stand?.luecke ?? null;
  useEffect(() => { if (luecke !== null) zurGelegten(el.current); }, [luecke, zeige]);
  const teile = [];
  for (let i = 0; i <= karten.length; i++) {
    const e = stand?.einsprueche.find((x) => x.luecke === i);
    const s = e && stand!.spieler.find((x) => x.id === e.spieler);
    if (luecke === i) teile.push(<div key={`l${i}`} className="luecke voll"><Griff /></div>);
    else if (e && s) teile.push(<div key={`l${i}`} className="luecke"><span className="fahne" style={farbig(s.farbe)}>{s.name}!</span></div>);
    else if (waehle) teile.push(<div key={`l${i}`} className="luecke"><button onClick={() => waehle(i)} aria-label={`Einspruch: ${lueckenName(karten, i)}`}><Plus karten={karten} i={i} /></button></div>);
    if (karten[i]) teile.push(<Streifen key={karten[i]!.id} karte={karten[i]!} />);
  }
  return <Achse><div className={`senkrecht ${waehle ? '' : 'nurschau'}`} ref={el}>{teile}</div></Achse>;
}

function Zuschauen({ stand, ichId, tu }: { stand: Stand; ichId: string; tu: Tu }) {
  const [meine, setMeine] = useState(false);
  const [waehlt, setWaehlt] = useState(false);
  const [sendet, setSendet] = useState(false);
  // Solange Einspruch möglich ist, wird er auch nach einem Funkloch noch nachgeschickt
  const gilt = useRef(false);
  gilt.current = stand.phase === 'EINSPRUCH' && !stand.einsprueche.some((e) => e.spieler === ichId);
  useEffect(() => () => { gilt.current = false; }, []);
  const aktiv = stand.spieler.find((s) => s.id === stand.aktiv);
  const ich = stand.spieler.find((s) => s.id === ichId)!;
  if (!aktiv) return null;
  const einspruch = stand.phase === 'EINSPRUCH';
  const mein = stand.einsprueche.some((e) => e.spieler === ichId);
  const gepasst = stand.gepasst.includes(ichId);
  const offen = einspruch && !mein && !gepasst;
  const darf = offen && ich.chips > 0;
  const zeigeMeine = meine && !darf;
  const schicke = async (name: string, daten: object) => {
    setSendet(true);
    await tu(name, { nr: stand.nr, ...daten }, () => gilt.current);
    setSendet(false);
  };
  return (
    <main className="zug" style={farbig((zeigeMeine ? ich : aktiv).farbe)}>
      <p className="led ansage">
        {darf && waehlt ? 'Wo gehört sie hin?'
          : darf ? (stand.luecke === null ? 'Nichts gelegt!' : 'Liegt das richtig?')
          : mein ? 'Einspruch liegt!'
          : einspruch ? (offen ? 'Kein Chip für Einspruch' : 'Gleich wird aufgedeckt')
          : `${aktiv.name} ist dran`}
      </p>
      {!darf && (
        <div className="reiter" role="group" aria-label="Zeitleiste wählen">
          <button aria-pressed={!zeigeMeine} onClick={() => setMeine(false)}>{aktiv.name}</button>
          <button aria-pressed={zeigeMeine} onClick={() => setMeine(true)}>Meine Karten</button>
        </div>
      )}
      <Liste karten={zeigeMeine ? ich.karten : aktiv.karten} stand={zeigeMeine ? null : stand} zeige={`${stand.phase}${waehlt}`} waehle={darf && waehlt && !sendet ? (luecke) => void schicke('zug:einspruch', { luecke }) : undefined} />
      {darf && (waehlt ? <button className="taste grau" onClick={() => setWaehlt(false)}>Doch nicht</button> : (
        <div className="einsprechen">
          <div className="sockel"><button className="dom" onClick={() => setWaehlt(true)}>Einspruch!<small>1 Chip</small></button></div>
          <button className="taste grau" disabled={sendet} onClick={() => void schicke('zug:passen', {})}>Stimmt so</button>
        </div>
      ))}
    </main>
  );
}

function Aufgedeckt({ stand, empfangen, ichId, tu }: { stand: Stand; empfangen: number; ichId: string; tu: Tu }) {
  const offen = useOffen(stand, empfangen);
  const [sendet, setSendet] = useState(false);
  const a = stand.aufloesung!;
  const { kopf, satz, gut } = ausgang(stand, ichId);
  useEffect(() => { if (offen && (a.aktiv === ichId || a.einsprueche.some((e) => e.spieler === ichId))) navigator.vibrate?.(gut ? [40, 40, 120] : 250); }, [offen]);
  if (!offen) return <main className="hinsehen"><Brille dreht /><h1 className="led">Schau auf den Bildschirm!</h1></main>;
  return (
    <main className={`ergebnis ${gut ? 'gut' : 'schlecht'}`}>
      <h1 className="led">{kopf}</h1>
      <div className="led jahr" style={huelle(a.karte.jahr)}><b>{a.karte.jahr}</b><span>{a.karte.titel}</span><span className="wer">{a.karte.interpret}</span></div>
      <p>{satz}</p>
      {a.aktiv === ichId && <TippErgebnis stand={stand} />}
      {a.aktiv === ichId && <button className="taste gross" disabled={sendet} onClick={async () => { setSendet(true); if (!(await tu('zug:weiter', { nr: stand.nr }))) setSendet(false); }}>Weiter</button>}
    </main>
  );
}
