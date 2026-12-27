import { useEffect, useRef, useState, type RefObject } from 'react';
import QRCode from 'qrcode';
import { JAHRE, REGELN, RICHTUNGEN, SPRACHEN, type Auswahl, type Karte, type PauseGrund, type Richtung, type SpielerSicht, type Sprache, type Stand } from '../shared/typen';
import { hartnaeckig, merke, useNetz } from './netz';
import { aufgedeckt, leistenMasse, phasenZeit, vorDerAufloesung } from './bilanz';
import { Brille, Chips, DauertLange, Klang, Passt, TippErgebnis, ausgang, farbig, huelle, nameVon, rangfolge } from './Teile';
import { br } from './malen';
import { SIEG_MS, useEffekte } from './effekte';
import { lobbyPegel, useLobbymusik } from './lobbymusik';
import { useTon } from './ton';
import { BASIS, OHNE_SERVER, raumPfad } from './weg';
import { starteWand, type Bild } from './wand';

type Tu = (name: string, daten?: object) => Promise<boolean>;
type Schluessel = { code: string; token: string };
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
  const ton = useTon(raus ? null : stand, sende, verbunden);
  const phase = stand?.phase;
  const pause = stand?.pause;
  const laeuft = !!phase && phase !== 'LOBBY' && phase !== 'ENDE';
  useEffekte(raus ? null : stand, empfangen, ton);
  // Nach dem letzten Zug gehört der Raum erst der Fanfare, dann kommt die Lobbymusik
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
  const musik = useLobbymusik(!!phase && !laeuft && !raus && !fanfare && !siegtGerade, ton.laut);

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
  bild.current = stand && { stand, empfangen, analyse: ton.analyse.current, laedt };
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
    <div className="host">
      <canvas ref={leinwand} aria-hidden="true" />
      <main className="buehne" style={{ transform: `translate(-50%,-50%) scale(${mass})` }}>
        {phase === 'LOBBY' && <Lobby stand={stand} tu={tu} start={() => { ton.freischalten(); return tu('host:start'); }} />}
        {laeuft && <Runde key="runde" stand={stand} empfangen={empfangen} tu={tu} laut={ton.laut} setLaut={ton.setLaut} />}
        {phase === 'ENDE' && <Ende stand={stand} tu={tu} />}
        {!laeuft && <Klang musik={musik} laut={ton.laut} setLaut={ton.setLaut} />}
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

function Schilder({ stand, spieler, gewinner, extra }: { stand: Stand; spieler: SpielerSicht[]; /** gesetzt, sobald das Urteil steht */ gewinner?: string | null; extra?: (s: SpielerSicht) => React.ReactNode }) {
  const n = Math.max(1, spieler.length);
  const w = Math.min(300, (1872 - (n - 1) * 12) / n);
  return (
    <ul className="schilder">
      {spieler.map((s) => (
        <li key={s.id} className={`schild ${w < 290 ? 'schmal' : ''} ${gewinner === undefined ? (s.id === stand.aktiv ? 'dran' : '') : s.id === gewinner ? 'gewinner' : ''} ${stand.phase !== 'LOBBY' && stand.phase !== 'ENDE' && s.karten.length >= stand.ziel - 1 ? 'matchball' : ''} ${stand.sieger.includes(s.id) ? 'sieger' : ''} ${s.verbunden ? '' : 'weg'}`} style={{ ...farbig(s.farbe), width: w }}>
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

/** Knopfreihe zum An- und Ausschalten. „Alle“ leuchtet, solange nichts ausgewählt ist. */
function Mehrfach<T extends string | number>({ was, namen, an, setze }: { was: string; namen: [T, string][]; an: T[]; setze: (an: T[]) => void }) {
  return (
    <div className="wahl" role="group" aria-label={was}>
      <button aria-pressed={!an.length} onClick={() => setze([])}>Alle</button>
      {namen.map(([w, name]) => <button key={w} aria-pressed={an.includes(w)} onClick={() => setze(an.includes(w) ? an.filter((x) => x !== w) : [...an, w])}>{name}</button>)}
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
  const knapp = stand.anzahl < zuege(stand.ziel, stand.spieler.length) + stand.spieler.length;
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
          <legend>Songs <b className={knapp ? 'knapp' : ''}>{stand.anzahl}</b></legend>
          <Mehrfach was="Jahrzehnte" namen={Object.entries(JAHRE).map(([w, n]) => [Number(w), n])} an={stand.auswahl.jahre} setze={(jahre) => wahl({ jahre })} />
          <Mehrfach was="Musikrichtungen" namen={Object.entries(RICHTUNGEN) as [Richtung, string][]} an={stand.auswahl.richtungen} setze={(richtungen) => wahl({ richtungen })} />
          <div className="wahl" role="group" aria-label="Sprache">
            {(Object.entries(SPRACHEN) as [Sprache, string][]).map(([w, name]) => <button key={w} aria-pressed={stand.auswahl.sprache === w} onClick={() => wahl({ sprache: w })}>{name}</button>)}
          </div>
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
        disabled={fehlen > 0 || startet}
        onClick={async () => { setStartet(true); if (!(await start())) setStartet(false); }}
      >
        {fehlen > 0 ? (fehlen === 1 ? 'Noch 1 Spieler nötig' : `Noch ${fehlen} Spieler nötig`) : startet ? 'Geht los …' : 'Spiel starten'}
      </button>
    </>
  );
}

/* ---------- Runde ---------- */

function Runde({ stand, empfangen, tu, laut, setLaut }: { stand: Stand; empfangen: number; tu: Tu; laut: number; setLaut: (n: number) => void }) {
  const aktiv = stand.spieler.find((s) => s.id === stand.aktiv);
  const a = stand.phase === 'AUFLOESUNG' ? stand.aufloesung : null;
  // Schritte der Auflösung: 0 dunkel, 1 Titel, 2 Urteil
  const [, neu] = useState(0);
  const zeit = a ? phasenZeit(stand, empfangen) : 0;
  const schritt = !a ? 0 : zeit >= REGELN.spannungMs ? 2 : zeit >= 2100 ? 1 : 0;
  useEffect(() => {
    if (!a || schritt === 2 || stand.pause) return;
    const t = setTimeout(() => neu((x) => x + 1), (schritt ? REGELN.spannungMs : 2100) - zeit + 20);
    return () => clearTimeout(t);
  });
  const offen = !!a && schritt === 2;
  const ansage = a ? (offen ? `${a.karte.jahr}: ${a.karte.titel} von ${a.karte.interpret}. ${ausgang(stand).kopf} ${ausgang(stand).satz}` : '')
    : stand.phase === 'HOEREN' ? `${stand.uebersprungen ? `Das war ${stand.uebersprungen.titel} von ${stand.uebersprungen.interpret}, ${stand.uebersprungen.jahr}. ` : ''}${aktiv?.name ?? ''} ist dran. Hört hin!`
    : stand.phase === 'EINSPRUCH' ? `Einspruch gegen ${aktiv?.name ?? ''}?`
    : 'Wohin gehört der Song?';
  const weg = !!aktiv && !aktiv.verbunden && (stand.phase === 'HOEREN' || stand.phase === 'PLATZIEREN');

  return (
    <div className={`runde ${stand.phase.toLowerCase()} ${a && !offen ? 'spannung' : ''}`}>
      <p className="nurlaut" role="status">{ansage}</p>
      <Schilder stand={stand} spieler={a && !offen ? vorDerAufloesung(stand) : stand.spieler} gewinner={offen ? a.gewinner : undefined} />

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
        karte={schritt > 0 && a ? a.karte : null}
        urteil={offen ? a.richtig : null}
        fahnen={a && offen ? a.einsprueche.map((e) => ({ ...e, zeichen: e.spieler === a.gewinner ? '✓' : e.richtig ? 'zu spät' : '✗' })) : (a ?? stand).einsprueche.map(({ spieler, luecke }) => ({ spieler, luecke }))}
      />

      <footer className="fuss">
        <span>Raum <b>{stand.code}</b></span>
        <span>{stand.uebrig} Karten übrig</span>
        <label>Lautstärke <input type="range" min={0} max={1} step={0.05} value={laut} onChange={(e) => setLaut(Number(e.target.value))} onPointerUp={(e) => e.currentTarget.blur()} /></label>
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
function Kartenplatte({ k, w, x, h = 184, art = '' }: { k: Karte; w: number; x: number; h?: number; art?: string }) {
  const hoch = (h - TITEL_HOCH) / 1.05;
  return (
    <div className={`platte-karte ${art}`} style={{ ...huelle(k.jahr), width: w, left: x, height: h }}>
      {w < 150 ? <b className="zwei" style={{ fontSize: Math.min(104, w * 0.95, (h - 8) / 1.78) }}>{String(k.jahr).slice(0, 2)}<br />{String(k.jahr).slice(2)}</b> : <b style={{ fontSize: Math.min(w > 250 ? 122 : 104, w * 0.52, w >= 200 ? hoch : 999) }}>{k.jahr}</b>}
      {w >= 200 && <span style={{ height: TITEL_HOCH, fontSize: titelSchrift(k.titel, w - 24) }}><em>{k.titel}</em></span>}
    </div>
  );
}

/** Zeitleiste des aktiven Spielers: Glasplatten, dazwischen die gelegte Karte, darüber die Einsprüche */
function Leiste({ stand, karten, luecke, karte, urteil, fahnen }: { stand: Stand; karten: Karte[]; luecke: number | null; karte: Karte | null; urteil: boolean | null; fahnen: Fahne[] }) {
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
        ? <Kartenplatte k={karte} w={m.w} x={m.gelegt} art={`gelegt ${urteil === null ? 'golden' : urteil ? 'gut' : 'schlecht'}`} />
        : <div className="platte-karte gelegt zu" style={{ width: m.w, left: m.gelegt }}><Brille /></div>)}
      {!!f.length && <svg className="masten" viewBox="0 0 1920 1080" aria-hidden="true">{f.map((e) => <path key={e.spieler} d={`M${e.x + e.b / 2} 786 L${e.ziel} 800 V984`} stroke={stand.spieler.find((s) => s.id === e.spieler)?.farbe} />)}</svg>}
      {f.map((e) => (
        <span key={e.spieler} className={`fahne ${!e.zeichen ? '' : e.zeichen === '✓' ? 'gut' : 'schlecht'}`} style={{ ...farbig(stand.spieler.find((s) => s.id === e.spieler)?.farbe ?? '#e8582c'), left: e.x, width: e.b }}>
          {e.text}{e.zeichen && ` ${e.zeichen}`}
        </span>
      ))}
    </section>
  );
}

/* ---------- Ende ---------- */

function Ende({ stand, tu }: { stand: Stand; tu: Tu }) {
  const sieger = stand.spieler.filter((s) => stand.sieger.includes(s.id));
  const [sendet, setSendet] = useState(false);
  const text = `${sieger.map((s) => s.name).join(' & ')} ${sieger.length > 1 ? 'gewinnen' : 'gewinnt'}!`;
  const karten = [...(sieger[0]?.karten ?? [])];
  const m = leistenMasse(Math.max(1, karten.length), null);
  return (
    <div className="ende">
      <Schilder stand={stand} spieler={rangfolge(stand)} />
      <h1 className="nurlaut">{text}</h1>
      <section className="leiste" aria-label="Gewinnerkarten">{karten.map((k, i) => <Kartenplatte key={k.id} k={k} w={m.w} x={m.karte(i)} h={166} />)}</section>
      <button className="taste nochmal" disabled={sendet} onClick={async () => { setSendet(true); await tu('host:nochmal'); setSendet(false); }}>Noch eine Runde</button>
    </div>
  );
}
