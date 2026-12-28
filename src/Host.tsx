import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import QRCode from 'qrcode';
import { JAHRE, REGELN, RICHTUNGEN, SPRACHEN, type Auswahl, type Karte, type PauseGrund, type Richtung, type SpielerSicht, type Sprache, type Stand } from '../shared/typen';
import { hartnaeckig, merke, useNetz } from './netz';
import { KLAU, aufgedeckt, grundton, istDunkel, leistenMasse, phasenZeit, vorDerAufloesung } from './bilanz';
import { Brille, Chips, DauertLange, Klang, Passt, Songliste, Spielzeichen, TippErgebnis, ausgang, farbig, huelle, nameVon, rangfolge, spieleLied } from './Teile';
import { PAPIER, TINTE, br, mi } from './malen';
import { SIEG_MS, useEffekte } from './effekte';
import { lobbyPegel, useLobbymusik } from './lobbymusik';
import { useTon } from './ton';
import { BASIS, OHNE_SERVER, raumPfad } from './weg';
import { starteWand, type Bild } from './wand';

type Tu = (name: string, daten?: object) => Promise<boolean>;
type Schluessel = { code: string; token: string };
/** Wählbare Sekunden, in denen ein Song in den nächsten übergeht. 0: hart */
const UEBERGAENGE = [0, 3, 6];
/** Platz für zwei Zeilen Titel auf einer Karte */
const TITEL_HOCH = 74;

export function Host() {
  const [hinweis, setHinweis] = useState('');
  const lauf = useRef(0);
  const { stand, empfangen, verbunden, raus, sende } = useNetz(async (sende) => {
    const nr = ++lauf.current;
    const gilt = () => nr === lauf.current;
    const alt = merke.lies<Schluessel>('hipster-host');
    if (alt) {
      // Nur wenn der Server wirklich sagt, dass es den Raum nicht mehr gibt, kommt ein neuer
      const a = await hartnaeckig<Schluessel>(sende, 'host:zurueck', alt, gilt);
      if (a.ok || !gilt()) return;
      setHinweis('Der alte Raum ist weg. Hier ist ein neuer.');
    }
    const a = await hartnaeckig<Schluessel>(sende, 'host:neu', {}, gilt);
    if (a.ok && gilt()) merke.setze('hipster-host', { code: a.code, token: a.token });
  });
  const phase = stand?.phase;
  const pause = stand?.pause;
  const laeuft = !!phase && phase !== 'LOBBY' && phase !== 'ENDE';
  // Nach dem letzten Zug gehört der Raum erst der Fanfare, dann kommen die Songs des Siegers
  const [fanfare, setFanfare] = useState(false);
  const vorigePhase = useRef(phase);
  const siegtGerade = phase === 'ENDE' && vorigePhase.current === 'AUFLOESUNG';
  useEffect(() => {
    const alt = vorigePhase.current;
    vorigePhase.current = phase;
    if (phase !== 'ENDE' || alt !== 'AUFLOESUNG') return setFanfare(false);
    setFanfare(true);
    const t = setTimeout(() => setFanfare(false), SIEG_MS);
    return () => clearTimeout(t);
  }, [phase]);
  const [uebergang, setUebergang] = useState(() => merke.lies<number>('hipster-uebergang') ?? 0);
  const stelleUebergang = () => { const n = UEBERGAENGE[(UEBERGAENGE.indexOf(uebergang) + 1) % UEBERGAENGE.length]!; setUebergang(n); merke.setze('hipster-uebergang', n); };
  const jubelt = fanfare || siegtGerade;
  const ton = useTon(raus ? null : stand, sende, verbunden, phase === 'ENDE' && (jubelt || !!stand?.liedAus), uebergang);
  useEffekte(raus ? null : stand, empfangen, ton);
  // Hat der Sieger nichts geholt oder lädt nichts, bleibt es bei der Lobbymusik
  const lieder = phase === 'ENDE' && !!stand?.audio && ton.pannen < 3;
  const lobbymusik = useLobbymusik(!!phase && !laeuft && !raus && !jubelt && !lieder, ton.laut);
  const musik = lieder ? { ein: !stand.liedAus, gesperrt: !ton.frei, stelleUm: () => void sende('host:ruhe', { an: !stand.liedAus }) } : lobbymusik;

  const tu: Tu = async (name, daten) => {
    const a = await sende(name, daten);
    setHinweis(a.ok ? '' : a.fehler);
    return a.ok;
  };
  useEffect(() => {
    if (!hinweis) return;
    const t = setTimeout(() => setHinweis(''), 4000);
    return () => clearTimeout(t);
  }, [hinweis]);

  useEffect(() => {
    if (!laeuft || !verbunden || raus) return;
    // Nur ein kurzer WLAN-Aussetzer: ohne Klick weitermachen, der Ton ist ja schon erlaubt
    if (pause === 'host' && ton.frei) void sende('host:pause', { an: false });
    // Ohne erlaubten Ton darf die Uhr nicht weiterlaufen
    if (!pause && !ton.frei) void sende('host:pause', { an: true });
  }, [laeuft, pause, ton.frei, verbunden, raus, sende]);

  // Vom Handy gestartet wird ohne Klick an diesem Bildschirm. Deshalb schon hier versuchen, ob der Browser Ton erlaubt.
  const { versuche } = ton;
  useEffect(() => { if (phase === 'LOBBY') void versuche(); }, [phase, versuche]);

  /* Leertaste: Pause oder Weiter, solange kein Knopf den Fokus hat */
  const taste = useRef<() => void>(() => {});
  taste.current = () => {
    if (!stand || !laeuft || pause) return;
    if (phase === 'AUFLOESUNG') void (aufgedeckt(stand, empfangen) && tu('host:weiter', { nr: stand.nr }));
    else void tu('host:pause', { an: true });
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || (e.target instanceof HTMLElement && e.target.closest('button,input,a,dialog,[popover]'))) return;
      e.preventDefault();
      taste.current();
    };
    addEventListener('keydown', h);
    return () => removeEventListener('keydown', h);
  }, []);

  /* Fest gebaute Bühne von 1920 × 1080, auf jedes Fenster skaliert */
  const [mass, setMass] = useState(0);
  useEffect(() => {
    const m = () => {
      const s = Math.min(innerWidth / 1920, innerHeight / 1080);
      document.documentElement.style.setProperty('--s', String(s));
      setMass(s);
    };
    m();
    addEventListener('resize', m);
    return () => removeEventListener('resize', m);
  }, []);

  /* Leinwand */
  const leinwand = useRef<HTMLCanvasElement>(null);
  const [laedt, setLaedt] = useState(false);
  useEffect(() => {
    setLaedt(false);
    if (phase !== 'HOEREN' || pause) return;
    const t = setTimeout(() => setLaedt(stand?.restMs === null), 2000);
    return () => clearTimeout(t);
  }, [phase, stand?.nr, stand?.restMs, pause]);
  const bild = useRef<Bild | null>(null);
  bild.current = stand && { stand, empfangen, analyse: ton.analyse.current, lauscher: ton.lauscher.current, laedt };
  const analyse = ton.analyse as RefObject<AnalyserNode | null>;
  const bereit = !!stand && !raus;
  useEffect(() => (bereit ? starteWand(leinwand.current!, () => bild.current && { ...bild.current, analyse: lobbyPegel() ?? analyse.current }) : undefined), [bereit, analyse]);

  if (raus)
    return (
      <main className="mitte">
        <Brille />
        <h1>In einem anderen Fenster offen</h1>
        <button className="taste" onClick={() => location.reload()}>Hier weiterspielen</button>
      </main>
    );
  if (!stand) return <main className="mitte"><Brille dreht /><p>{verbunden ? 'Raum wird geöffnet …' : 'Verbinde …'}</p><DauertLange /></main>;

  return (
    <div className="host" onPointerDownCapture={() => { if (!laeuft && !ton.frei) ton.freischalten(); }}>
      <canvas ref={leinwand} aria-hidden="true" />
      <main className="buehne" style={{ transform: `translate(-50%,-50%) scale(${mass})` }}>
        {phase === 'LOBBY' && <Lobby stand={stand} tu={tu} start={() => { ton.freischalten(); return tu('host:start'); }} />}
        {laeuft && <Runde key="runde" stand={stand} empfangen={empfangen} tu={tu} laut={ton.laut} setLaut={ton.setLaut} stumm={stand.stumm} />}
        {phase === 'ENDE' && <Ende stand={stand} tu={tu} />}
        {!laeuft && <Klang musik={musik} laut={ton.laut} setLaut={ton.setLaut} />}
        {!laeuft && <button className="uebergang" onClick={stelleUebergang}>Übergang {uebergang ? `${uebergang} Sek.` : 'aus'}</button>}
        {(hinweis || !verbunden) && <p className="meldung" role="alert">{verbunden ? hinweis : 'Verbindung weg. Ich versuche es weiter …'}</p>}
      </main>
      {laeuft && (pause || !ton.frei) && <Pause code={stand.code} grund={pause ?? 'host'} weiter={() => { ton.freischalten(); void tu('host:pause', { an: false }); }} />}
    </div>
  );
}

const PAUSE: Record<PauseGrund, [string, string, string]> = {
  hand: ['Pause', 'Die Zeit steht.', 'Weiterspielen'],
  host: ['Pause', 'Die Zeit steht.', 'Weiterspielen'],
  ton: ['Die Musik lädt nicht', 'Prüf die Internetverbindung.', 'Noch mal versuchen'],
  leer: ['Kein Handy da', 'Sobald eins zurück ist, geht es weiter.', 'Trotzdem weiter'],
};
function Pause({ grund, code, weiter }: { grund: PauseGrund; code: string; weiter: () => void }) {
  const d = useRef<HTMLDialogElement>(null);
  useEffect(() => d.current?.showModal(), []);
  return (
    <dialog ref={d} className="glas pause" onCancel={(e) => { e.preventDefault(); weiter(); }}>
      <h2>{PAUSE[grund][0]}</h2>
      <p>{PAUSE[grund][1]}</p>
      <button className="taste" autoFocus onClick={weiter}>{PAUSE[grund][2]}</button>
      <Zugang code={code} />
    </dialog>
  );
}

/* ---------- Schilder ---------- */

const schildBreite = (n: number) => Math.min(300, (1872 - (n - 1) * 12) / n);

function Schilder({ stand, spieler, gewinner, extra, schluckt }: { stand: Stand; /** Die geschnappte Karte ist gerade angekommen */ schluckt?: boolean; spieler: SpielerSicht[]; /** gesetzt, sobald das Urteil steht */ gewinner?: string | null; extra?: (s: SpielerSicht) => React.ReactNode }) {
  const n = Math.max(1, spieler.length);
  const w = schildBreite(n);
  return (
    <ul className="schilder">
      {spieler.map((s) => (
        <li key={s.id} className={`schild ${w < 290 ? 'schmal' : ''} ${gewinner === undefined ? (s.id === stand.aktiv ? 'dran' : '') : s.id === gewinner ? `gewinner ${schluckt ? 'schluckt' : ''}` : ''} ${stand.phase !== 'LOBBY' && stand.phase !== 'ENDE' && s.karten.length >= stand.ziel - 1 ? 'matchball' : ''} ${stand.sieger.includes(s.id) ? 'sieger' : ''} ${s.verbunden ? '' : 'weg'}`} style={{ ...farbig(s.farbe), width: w }}>
          <Passt text={s.name} h={54} w={w - 24} klasse="name" />
          {extra ? extra(s) : (
            <span className="werte">
              <span className="punkte"><b key={s.karten.length}>{s.karten.length}</b><small>/{stand.ziel}</small></span>
              <Chips n={s.chips} />
            </span>
          )}
          {!s.verbunden && <span className="stempel">Handy weg</span>}
        </li>
      ))}
    </ul>
  );
}

/* ---------- Lobby ---------- */

const NUR_HIER = /^(localhost|127\.|\[::1\])/;
/** Adresse, unter der die Handys den Raum finden. null = kein WLAN */
function useAdresse(): string | null | undefined {
  const lokal = !OHNE_SERVER && NUR_HIER.test(location.hostname);
  const [basis, setBasis] = useState<string | null | undefined>(lokal ? undefined : BASIS);
  useEffect(() => {
    if (!lokal) return;
    const frag = () => fetch('/api/info').then((r) => r.json()).then((d: { wlan: string | null }) => setBasis(d.wlan)).catch(() => {});
    void frag();
    const t = setInterval(frag, 5000);
    return () => clearInterval(t);
  }, [lokal]);
  return basis;
}

function QR({ adresse }: { adresse: string }) {
  const [qr, setQr] = useState('');
  useEffect(() => void QRCode.toString(adresse, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#211a26', light: '#f6e8c4' } }).then(setQr), [adresse]);
  return <div className="qr" role="img" aria-label={`QR-Code für ${adresse}`} dangerouslySetInnerHTML={{ __html: qr }} />;
}
const ohneHttp = (s: string) => s.replace(/^https?:\/\//, '');

/** Klein in Pause und Verwalten: Hier kommen neue Handys ins laufende Spiel */
function Zugang({ code }: { code: string }) {
  const basis = useAdresse();
  if (!basis) return basis === null ? <p>Kein WLAN gefunden</p> : null;
  const adresse = `${basis}${raumPfad(code)}`;
  return <div className="zugang"><QR adresse={adresse} /><span>Neues Handy?<b>{ohneHttp(adresse)}</b></span></div>;
}

/** Grobe Schätzung: Zwei von drei Karten sitzen, ein Zug dauert rund 45 Sekunden */
const zuege = (ziel: number, spieler: number) => ((ziel - 1) / 0.66) * Math.max(REGELN.minSpieler, spieler);
const spieldauer = (ziel: number, spieler: number) => Math.max(5, Math.round((zuege(ziel, spieler) * 0.75) / 5) * 5);

/** Knopfreihe zum An- und Ausschalten. Bei „Alle“ sind auch alle einzelnen an, dann genügt ein Druck, um eins wegzulassen.
 *  „Alle“ noch einmal gedrückt schaltet alles aus, um einzelne auszusuchen. `an` leer heißt für das Spiel: alle. */
function Mehrfach<T extends string | number>({ was, namen, an, setze, leer, setzeLeer }: { was: string; namen: [T, string][]; an: T[]; setze: (an: T[]) => void; leer: boolean; setzeLeer: (leer: boolean) => void }) {
  const alle = namen.map(([w]) => w), aktiv = leer ? [] : an.length ? an : alle;
  const nimm = (neu: T[]) => {
    setzeLeer(!neu.length);
    if (neu.length) setze(neu.length === alle.length ? [] : neu);
  };
  return (
    <div className="wahl" role="group" aria-label={was}>
      <button aria-pressed={aktiv.length === alle.length} onClick={() => nimm(aktiv.length === alle.length ? [] : alle)}>Alle</button>
      {namen.map(([w, name]) => <button key={w} aria-pressed={aktiv.includes(w)} onClick={() => nimm(aktiv.includes(w) ? aktiv.filter((x) => x !== w) : [...aktiv, w])}>{name}</button>)}
    </div>
  );
}

function Lobby({ stand, tu, start }: { stand: Stand; tu: Tu; start: () => Promise<boolean> }) {
  const basis = useAdresse();
  const adresse = basis && `${basis}${raumPfad(stand.code)}`;
  const [startet, setStartet] = useState(false);
  const [sicher, setSicher] = useState<string | null>(null);
  const fehlen = REGELN.minSpieler - stand.spieler.length;
  const kurz = adresse ? ohneHttp(adresse) : '';
  const wahl = (neu: Partial<Auswahl>) => void tu('host:einstellungen', { auswahl: { ...stand.auswahl, ...neu } });
  const zeiten: readonly number[] = REGELN.einspruchZeiten, zeit = zeiten.indexOf(stand.einspruchSek);
  /** Reihen, in denen gerade gar nichts an ist. Das weiß nur dieser Bildschirm, gestartet werden kann so nicht. */
  const [leer, setLeer] = useState<Record<string, boolean>>({});
  const nichts = Object.values(leer).some(Boolean);
  const reihe = (name: string) => ({ was: name, leer: !!leer[name], setzeLeer: (l: boolean) => setLeer((x) => ({ ...x, [name]: l })) });
  const knapp = nichts || stand.anzahl < zuege(stand.ziel, stand.spieler.length) + stand.spieler.length;
  return (
    <>
      <h1 className="nurlaut">Hitster, Raum <span className="raumcode">{stand.code}</span></h1>
      <section className="beitritt">
        <h2>Handy raus!</h2>
        {adresse ? <QR adresse={adresse} /> : <p className="qr leer">{basis === null ? 'Kein WLAN gefunden. Verbinde diesen Computer mit dem WLAN der Handys.' : ''}</p>}
        <p className="adresse"><Passt text={kurz} h={46} w={410} /></p>
        {adresse && <p>{OHNE_SERVER ? 'Mit der Handykamera scannen' : 'Im selben WLAN'}</p>}
      </section>
      <section className="einstellungen">
        <fieldset>
          <legend>Songs <b className={knapp ? 'knapp' : ''}>{nichts ? 0 : stand.anzahl}</b></legend>
          <Mehrfach {...reihe('Jahrzehnte')} namen={Object.entries(JAHRE).map(([w, n]) => [Number(w), n])} an={stand.auswahl.jahre} setze={(jahre) => wahl({ jahre })} />
          <Mehrfach {...reihe('Musikrichtungen')} namen={Object.entries(RICHTUNGEN) as [Richtung, string][]} an={stand.auswahl.richtungen} setze={(richtungen) => wahl({ richtungen })} />
          <Mehrfach {...reihe('Sprache')} namen={(Object.entries(SPRACHEN) as [Sprache, string][]).filter(([w]) => w !== 'alle')} an={stand.auswahl.sprache === 'alle' ? [] : [stand.auswahl.sprache]} setze={([w]) => wahl({ sprache: w ?? 'alle' })} />
        </fieldset>
        <button className="schalter" role="switch" aria-checked={stand.chipLeicht} onClick={() => void tu('host:einstellungen', { chipLeicht: !stand.chipLeicht })}>
          <span>Leichter Chip<small>{stand.chipLeicht ? 'Titel oder Interpret reicht' : 'Titel und Interpret nötig'}</small></span><i />
        </button>
        <div className="ziel" role="group" aria-label="Zeit für Einspruch">
          <button onClick={() => void tu('host:einstellungen', { einspruchSek: zeiten[zeit - 1] })} disabled={zeit <= 0} aria-label="Weniger Zeit für Einspruch">−</button>
          <output><b>{stand.einspruchSek}</b> Sek. für Einspruch</output>
          <button onClick={() => void tu('host:einstellungen', { einspruchSek: zeiten[zeit + 1] })} disabled={zeit >= zeiten.length - 1} aria-label="Mehr Zeit für Einspruch">+</button>
        </div>
        <div className="ziel" role="group" aria-label="Karten zum Sieg">
          <button onClick={() => void tu('host:einstellungen', { ziel: stand.ziel - 1 })} disabled={stand.ziel <= REGELN.zielMin} aria-label="Weniger Karten">−</button>
          <output><b>{stand.ziel}</b> Karten zum Sieg<small>{knapp ? 'Songs reichen evtl. nicht' : `etwa ${spieldauer(stand.ziel, stand.spieler.length)} Minuten`}</small></output>
          <button onClick={() => void tu('host:einstellungen', { ziel: stand.ziel + 1 })} disabled={stand.ziel >= REGELN.zielMax} aria-label="Mehr Karten">+</button>
        </div>
      </section>
      <section className="wer" aria-label="Wer spielt mit?">
        {stand.spieler.length ? (
          <Schilder stand={stand} spieler={stand.spieler} extra={(s) => <button className={`raus ${sicher === s.id ? 'warn' : ''}`} onBlur={() => setSicher(null)} onClick={() => (sicher === s.id ? void tu('host:entfernen', { id: s.id }) : setSicher(s.id))} aria-label={`${s.name} entfernen`}>{sicher === s.id ? 'Sicher?' : 'Entfernen'}</button>} />
        ) : <p className="ansage">Noch niemand da</p>}
      </section>
      <button
        className="taste gross start"
        disabled={fehlen > 0 || startet || nichts}
        onClick={async () => { setStartet(true); if (!(await start())) setStartet(false); }}
      >
        {fehlen > 0 ? (fehlen === 1 ? 'Noch 1 Spieler nötig' : `Noch ${fehlen} Spieler nötig`) : startet ? 'Geht los …' : nichts ? 'Erst Songs auswählen' : 'Spiel starten'}
      </button>
    </>
  );
}

/* ---------- Runde ---------- */

function Runde({ stand, empfangen, tu, laut, setLaut, stumm }: { stand: Stand; empfangen: number; tu: Tu; stumm: boolean; laut: number; setLaut: (n: number) => void }) {
  const aktiv = stand.spieler.find((s) => s.id === stand.aktiv);
  const a = stand.phase === 'AUFLOESUNG' ? stand.aufloesung : null;
  // Schritte der Auflösung: 0 dunkel, 1 Titel, 2 Urteil. Schnappt sich jemand die Karte: 3 fliegt sie los, 4 ist sie da
  const [, neu] = useState(0);
  const zeit = a ? phasenZeit(stand, empfangen) : 0;
  const geklaut = !!a && !a.richtig && !!a.gewinner;
  const zeiten = [2100, REGELN.spannungMs, ...(geklaut ? [REGELN.spannungMs + KLAU.ab * 1000, REGELN.spannungMs + KLAU.an * 1000] : [])];
  const schritt = !a ? 0 : zeiten.filter((z) => zeit >= z).length;
  useEffect(() => {
    if (!a || schritt === zeiten.length || stand.pause) return;
    const t = setTimeout(() => neu((x) => x + 1), zeiten[schritt]! - zeit + 20);
    return () => clearTimeout(t);
  });
  const offen = !!a && schritt >= 2;
  // Die Karte zählt erst, wenn sie beim Namen angekommen ist
  const unterwegs = geklaut && offen && schritt < 4;
  const spieler = a && !offen ? vorDerAufloesung(stand) : unterwegs ? stand.spieler.map((s) => (s.id === a.gewinner ? { ...s, karten: s.karten.filter((k) => k.id !== a.karte.id) } : s)) : stand.spieler;
  const ansage = a ? (offen ? `${a.karte.jahr}: ${a.karte.titel} von ${a.karte.interpret}. ${ausgang(stand).kopf} ${ausgang(stand).satz}` : '')
    : stand.phase === 'HOEREN' ? `${stand.uebersprungen ? `Das war ${stand.uebersprungen.titel} von ${stand.uebersprungen.interpret}, ${stand.uebersprungen.jahr}. ` : ''}${aktiv?.name ?? ''} ist dran. Hört hin!`
    : stand.phase === 'EINSPRUCH' ? `Einspruch gegen ${aktiv?.name ?? ''}?`
    : 'Wohin gehört der Song?';
  const weg = !!aktiv && !aktiv.verbunden && (stand.phase === 'HOEREN' || stand.phase === 'PLATZIEREN');

  return (
    <div className={`runde ${stand.phase.toLowerCase()} ${a && !offen ? 'spannung' : ''}`} style={{ '--vorn': istDunkel(grundton(stand, offen)) ? PAPIER : TINTE } as CSSProperties}>
      <p className="nurlaut" role="status">{ansage}</p>
      <Schilder stand={stand} spieler={spieler} gewinner={offen ? a.gewinner : undefined} schluckt={geklaut && schritt === 4} />

      {offen && (
        <div className="rechts">
          <TippErgebnis stand={stand} />
          <button className="taste" onClick={() => void tu('host:weiter', { nr: stand.nr })}>Weiter</button>
        </div>
      )}
      {weg && <button className="taste weitergeben" onClick={() => void tu('host:gibweiter', { nr: stand.nr })}>Zug weitergeben</button>}

      <Leiste
        stand={stand}
        karten={a ? a.zeitleiste : (aktiv?.karten ?? [])}
        luecke={a ? a.luecke : stand.luecke}
        weg={geklaut && schritt >= 3}
        karte={schritt > 0 && a ? a.karte : null}
        urteil={offen ? a.richtig : null}
        fahnen={a && offen ? a.einsprueche.map((e) => ({ ...e, zeichen: e.spieler === a.gewinner ? '✓' : e.richtig ? 'zu spät' : '✗' })) : (a ?? stand).einsprueche.map(({ spieler, luecke }) => ({ spieler, luecke }))}
      />

      {geklaut && schritt === 3 && <Flugkarte stand={stand} />}

      <footer className="fuss">
        <span>Raum <b>{stand.code}</b></span>
        <span>{stand.uebrig} Karten übrig</span>
        <label>{stumm ? 'Stumm' : 'Lautstärke'} <input type="range" min={0} max={1} step={0.05} value={laut} onChange={(e) => setLaut(Number(e.target.value))} onPointerUp={(e) => e.currentTarget.blur()} /></label>
        <button title="Leertaste" onClick={() => void tu('host:pause', { an: true })}>Pause</button>
        <button popoverTarget="verwalten">Verwalten</button>
      </footer>
      <Verwalten stand={stand} tu={tu} />
    </div>
  );
}

function Verwalten({ stand, tu }: { stand: Stand; tu: Tu }) {
  const [sicher, setSicher] = useState<string | null>(null);
  const feld = useRef<HTMLDivElement>(null);
  const eintrag = (id: string, text: string, frage: string, name: string, daten?: object) => (
    <li key={id}>
      {sicher === id ? (
        <><span>{frage}</span><button className="warn" onClick={() => { feld.current?.hidePopover(); void tu(name, daten); }}>Ja</button><button autoFocus onClick={() => setSicher(null)}>Nein</button></>
      ) : <button className="breit" onClick={() => setSicher(id)}>{text}</button>}
    </li>
  );
  return (
    <div id="verwalten" ref={feld} popover="auto" className="glas menue" onToggle={() => setSicher(null)}>
      <ul>
        {stand.spieler.map((s) => eintrag(s.id, `${s.name} entfernen`, `${s.name} raus?`, 'host:entfernen', { id: s.id }))}
        {eintrag('ende', 'Spiel abbrechen', 'Alles abbrechen?', 'host:abbrechen')}
      </ul>
      <Zugang code={stand.code} />
    </div>
  );
}

type Fahne = { spieler: string; luecke: number; /** Urteil: nur wer die Karte bekommt, hat ein ✓ */ zeichen?: string };

/** Größte Schrift, bei der ein Titel in zwei Zeilen passt */
function titelSchrift(titel: string, breite: number) {
  const worte = titel.split(' ');
  for (let px = 34; px > 18; px--) {
    let zeilen = 1, zeile = '';
    for (const wort of worte) {
      const neu = zeile ? `${zeile} ${wort}` : wort;
      if (br(neu, px * 0.712) <= breite) { zeile = neu; continue; }
      if (zeile) zeilen++;
      zeile = wort;
      if (br(wort, px * 0.712) > breite) zeilen = 9;
    }
    if (zeilen <= 2) return px;
  }
  return 18;
}

/** h: Höhe der Platte. Jahr und Titel müssen zusammen hineinpassen. */
function Kartenplatte({ k, w, x, h = 184, art = '', laeuft = false, spiele }: { k: Karte; w: number; x: number; h?: number; art?: string; laeuft?: boolean; /** Macht die Platte zum Knopf */ spiele?: () => void }) {
  const El = spiele ? 'button' : 'div';
  const hoch = (h - TITEL_HOCH) / 1.05;
  return (
    <El className={`platte-karte ${art}`} style={{ ...huelle(k.jahr), width: w, left: x, height: h }} onClick={spiele} aria-label={spiele && `${k.titel} von ${k.interpret}, ${k.jahr}, ${laeuft ? 'anhalten' : 'abspielen'}`}>
      {spiele && w >= 150 && <i className="rund"><Spielzeichen laeuft={laeuft} /></i>}
      {w < 150 ? <b className="zwei" style={{ fontSize: Math.min(104, w * 0.95, (h - 8) / 1.78) }}>{String(k.jahr).slice(0, 2)}<br />{String(k.jahr).slice(2)}</b> : <b style={{ fontSize: Math.min(w > 250 ? 122 : 104, w * 0.52, w >= 200 ? hoch : 999) }}>{k.jahr}</b>}
      {w >= 200 && <span style={{ height: TITEL_HOCH, fontSize: titelSchrift(k.titel, w - 24) }}><em>{k.titel}</em></span>}
    </El>
  );
}

/** Zeitleiste des aktiven Spielers: Glasplatten, dazwischen die gelegte Karte, darüber die Einsprüche */
function Leiste({ stand, karten, luecke, karte, urteil, fahnen, weg }: { stand: Stand; karten: Karte[]; /** Die gelegte Karte hat sich jemand geschnappt */ weg: boolean; luecke: number | null; karte: Karte | null; urteil: boolean | null; fahnen: Fahne[] }) {
  if (!karten.length) return null;
  const m = leistenMasse(karten.length, luecke);
  // Fahnen nebeneinander schieben, bis sich keine mehr überdeckt
  const stelle = (kurz: boolean) => {
    const f = [...fahnen].sort((a, b) => a.luecke - b.luecke).map((e) => {
      const name = nameVon(stand, e.spieler), text = kurz ? name.slice(0, 2) : name;
      return { ...e, text, ziel: m.luecke(e.luecke), b: br(text, 31) + (!e.zeichen ? 40 : e.zeichen.length > 1 ? br(` ${e.zeichen}`, 31) + 44 : kurz ? 72 : 80), x: 0 };
    });
    let ende = 40;
    for (const e of f) { e.x = Math.max(ende, e.ziel - e.b / 2); ende = e.x + e.b + 8; }
    let grenze = 1880;
    for (const e of [...f].reverse()) { e.x = Math.min(e.x, grenze - e.b); grenze = e.x - 8; }
    return { f, weit: Math.max(0, ...f.map((e) => Math.abs(e.x + e.b / 2 - e.ziel))) };
  };
  // Rutschen die Fahnen zu weit von ihrer Lücke weg, reichen Farbe und zwei Buchstaben
  const lang = stelle(false);
  const f = (lang.weit > 90 ? stelle(true) : lang).f;
  return (
    <section className={`leiste ${m.rand < 240 ? 'voll' : ''}`} aria-label="Zeitleiste">
      <span className="frueher">Früher</span>
      <span className="spaeter">Später</span>
      {karten.map((k, i) => <Kartenplatte key={k.id} k={k} w={m.w} x={m.karte(i)} />)}
      {luecke !== null && (karte
        ? <Kartenplatte k={karte} w={m.w} x={m.gelegt} art={`gelegt ${weg ? 'fort' : urteil === null ? 'golden' : urteil ? 'gut' : 'schlecht'}`} />
        : <div className="platte-karte gelegt zu" style={{ ...farbig(stand.spieler.find((s) => s.id === stand.aktiv)?.farbe ?? '#e8582c'), width: m.w, left: m.gelegt }}><Brille /></div>)}
      {!!f.length && <svg className="masten" viewBox="0 0 1920 1080" aria-hidden="true">{f.map((e) => <path key={e.spieler} d={`M${e.x + e.b / 2} 786 L${e.ziel} 800 V984`} stroke={stand.spieler.find((s) => s.id === e.spieler)?.farbe} />)}</svg>}
      {f.map((e) => (
        <span key={e.spieler} className={`fahne ${!e.zeichen ? '' : e.zeichen === '✓' ? 'gut' : 'schlecht'}`} style={{ ...farbig(stand.spieler.find((s) => s.id === e.spieler)?.farbe ?? '#e8582c'), left: e.x, width: e.b }}>
          {e.text}{e.zeichen && ` ${e.zeichen}`}
        </span>
      ))}
    </section>
  );
}

/** Die geschnappte Karte fliegt im Bogen aus der Zeitleiste hoch zum Namen und wird dabei klein */
function Flugkarte({ stand }: { stand: Stand }) {
  const el = useRef<HTMLDivElement>(null);
  const a = stand.aufloesung!, n = stand.spieler.length, i = stand.spieler.findIndex((s) => s.id === a.gewinner);
  const m = leistenMasse(a.zeitleiste.length, a.luecke), w = m.w;
  // Nichts gelegt: Dann startet sie aus der Mitte
  const x0 = a.luecke === null ? 960 : m.gelegt + w / 2, y0 = a.luecke === null ? 640 : 892;
  const x1 = 960 + (i - (n - 1) / 2) * (schildBreite(n) + 12), y1 = 116;
  useEffect(() => {
    const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bilder = Array.from({ length: 25 }, (_, k) => {
      const t = k / 24, hub = Math.min(1, t / 0.2), f = Math.max(0, (t - 0.12) / 0.88) ** 1.7;
      const x = mi(x0, x1, f) + Math.sin(Math.PI * f) * (x1 < x0 ? -1 : 1) * -140;
      const y = mi(y0, y1, f) - Math.sin(Math.PI * hub) * 26 * (1 - f);
      return { transform: `translate(${x - x0}px, ${y - y0}px) rotate(${mi(-4, x1 < x0 ? -372 : 364, f)}deg) scale(${mi(1 + 0.16 * Math.sin((Math.PI / 2) * hub), 0.16, f ** 1.2)})`, opacity: t > 0.94 ? 1 - (t - 0.94) / 0.06 : 1 };
    });
    const flug = el.current!.animate(ruhig ? [{ opacity: 1 }, { opacity: 0 }] : bilder, { duration: (KLAU.an - KLAU.ab) * 1000, fill: 'both' });
    return () => flug.cancel();
  }, [x0, x1, y0]);
  return <div ref={el} className="flugkarte" style={{ left: x0 - w / 2, top: y0 - 92, width: w }}><Kartenplatte k={a.karte} w={w} x={0} /></div>;
}

/* ---------- Ende ---------- */

function Ende({ stand, tu }: { stand: Stand; tu: Tu }) {
  const sieger = stand.spieler.filter((s) => stand.sieger.includes(s.id));
  const [sendet, setSendet] = useState(false);
  const text = `${sieger.map((s) => s.name).join(' & ')} ${sieger.length > 1 ? 'gewinnen' : 'gewinnt'}!`;
  const songs = useRef<HTMLDialogElement>(null);
  const karten = [...(sieger[0]?.karten ?? [])];
  const m = leistenMasse(Math.max(1, karten.length), null);
  return (
    <div className="ende">
      <Schilder stand={stand} spieler={rangfolge(stand)} />
      <h1 className="nurlaut">{text}</h1>
      <section className="leiste" aria-label="Gewinnerkarten">{karten.map((k, i) => <Kartenplatte key={k.id} k={k} w={m.w} x={m.karte(i)} h={166} art={k.id === stand.siegerlied ? 'laeuft' : ''} laeuft={k.id === stand.siegerlied && !stand.liedAus} spiele={() => spieleLied(stand, tu, 'host', k.id, false)} />)}</section>
      <button className="taste nochmal" disabled={sendet} onClick={async () => { setSendet(true); await tu('host:nochmal'); setSendet(false); }}>Noch eine Runde</button>
      {!!stand.verlauf.length && <button className="alle" onClick={() => songs.current!.showModal()}>Alle Songs</button>}
      <dialog ref={songs} className="glas songs" aria-label="Alle Songs" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <header><h2>Alle Songs</h2><button className="taste grau" onClick={() => songs.current!.close()}>Schließen</button></header>
        <Songliste stand={stand} tu={tu} wer="host" />
      </dialog>
    </div>
  );
}
