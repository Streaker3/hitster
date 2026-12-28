import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REGELN, type Richtung, type Song, type Sprache } from '../shared/typen';
import { Spiel, lueckePasst, waehleSongs } from '../server/spiel';
import { ausgang } from '../src/Teile';
import { SCRATCH, VORLAUF, scratchTempo, scratchTon } from '../src/scratch';
import { findeBeat } from '../src/takt';

const song = (jahr: number, id = `s${jahr}`): Song => ({ id, titel: `Titel ${id}`, interpret: `Band ${id}`, jahr, titelAuch: [], interpretAuch: [], deutsch: false, richtung: 'pop', audioUrl: '' });
const viele = Array.from({ length: 60 }, (_, i) => song(1960 + i));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** Spiel mit festen Zeitleisten und bekanntem nächsten Song, aktiv ist immer A, bereit zum Platzieren */
function aufbau(opt: { a?: number[]; b?: number[]; c?: number[]; song?: number; ziel?: number } = {}) {
  const sp = new Spiel('TEST', viele, () => {}, () => 0);
  const [a, b, c] = ['Anna', 'Ben', 'Cem'].map((n) => sp.tritBei(n));
  sp.setzeEinstellungen({ ziel: opt.ziel ?? 10 });
  sp.starte();
  a!.karten = (opt.a ?? [1975, 1984, 1999]).map((j) => song(j, `a${j}`));
  b!.karten = (opt.b ?? [1980]).map((j) => song(j, `b${j}`));
  c!.karten = (opt.c ?? [1990]).map((j) => song(j, `c${j}`));
  sp.song = song(opt.song ?? 1990, 'neu');
  sp.tonLaeuft(sp.audio!);
  vi.advanceTimersByTime(REGELN.hoerenMs);
  expect(sp.phase).toBe('PLATZIEREN');
  return { sp, a: a!, b: b!, c: c! };
}
const st = (sp: Spiel) => sp.sicht({ host: true });

describe('Lücken', () => {
  const k = [1975, 1984, 1984, 1999].map((j) => song(j));
  it('davor, dazwischen, danach', () => {
    expect(lueckePasst(k, 0, 1970)).toBe(true);
    expect(lueckePasst(k, 1, 1980)).toBe(true);
    expect(lueckePasst(k, 4, 2005)).toBe(true);
    expect(lueckePasst(k, 1, 1990)).toBe(false);
  });
  it('gleiches Jahr zählt auf beiden Seiten', () => {
    for (const l of [1, 2, 3]) expect(lueckePasst(k, l, 1984)).toBe(true);
    expect(lueckePasst(k, 4, 1984)).toBe(false);
  });
});

describe('Zug', () => {
  it('Start: je eine Karte und zwei Chips, Zeit erst wenn der Ton läuft', () => {
    const sp = new Spiel('TEST', viele);
    sp.tritBei('Anna'); sp.tritBei('Ben'); sp.starte();
    expect(sp.spieler.map((s) => [s.karten.length, s.chips])).toEqual([[1, 2], [1, 2]]);
    vi.advanceTimersByTime(120_000);
    expect(sp.phase).toBe('HOEREN');
    expect(sp.pause).toBe('ton');
    expect(st(sp).restMs).toBe(null);
  });
  it('richtig: Karte bleibt an der Stelle', () => {
    const { sp, a, b, c } = aufbau();
    sp.bestaetige(a.id, sp.nr, { luecke: 2 });
    expect(sp.phase).toBe('EINSPRUCH');
    sp.passe(b.id, sp.nr); sp.passe(c.id, sp.nr);
    expect(sp.phase).toBe('AUFLOESUNG');
    expect(a.karten.map((k) => k.jahr)).toEqual([1975, 1984, 1990, 1999]);
    expect(st(sp).aufloesung).toMatchObject({ richtig: true, gewinner: a.id });
  });
  it('falsch ohne Einspruch: Karte fliegt raus, nach 10 s wird aufgelöst', () => {
    const { sp, a } = aufbau();
    sp.bestaetige(a.id, sp.nr, { luecke: 0 });
    vi.advanceTimersByTime(REGELN.einspruchMs - 1);
    expect(sp.phase).toBe('EINSPRUCH');
    vi.advanceTimersByTime(1);
    expect(st(sp).aufloesung).toMatchObject({ richtig: false, gewinner: null });
    expect(a.karten).toHaveLength(3);
  });
  it('Zeit um: der Entwurf zählt, ohne Entwurf ist die Karte weg', () => {
    const x = aufbau();
    x.sp.entwurf(x.a.id, x.sp.nr, { luecke: 2, titel: 'titel neu', interpret: 'band neu' });
    vi.advanceTimersByTime(REGELN.platzierenMs);
    expect(x.sp.phase).toBe('EINSPRUCH');
    vi.advanceTimersByTime(REGELN.einspruchMs);
    expect(x.a.karten).toHaveLength(4);
    expect(x.a.chips).toBe(3);
    const y = aufbau();
    vi.advanceTimersByTime(REGELN.platzierenMs + REGELN.einspruchMs);
    expect(y.sp.phase).toBe('AUFLOESUNG');
    expect(y.a.karten).toHaveLength(3);
  });
  it('nach der Auflösung ist der Nächste dran, alte Klicks verpuffen', () => {
    const { sp, a, b } = aufbau();
    const alt = sp.nr;
    sp.bestaetige(a.id, alt, { luecke: 2 });
    vi.advanceTimersByTime(REGELN.einspruchMs);
    sp.weiter(alt);
    expect(st(sp).aktiv).toBe(b.id);
    sp.weiter(alt);
    expect(st(sp).aktiv).toBe(b.id);
    expect(() => sp.bestaetige(a.id, alt, { luecke: 0 })).toThrow();
  });
  it('andere dürfen nicht platzieren, Unsinn wird abgelehnt', () => {
    const { sp, a, b } = aufbau();
    expect(() => sp.bestaetige(b.id, sp.nr, { luecke: 0 })).toThrow(/nicht dran/);
    for (const l of [-1, 4, 1.5, NaN]) expect(() => sp.bestaetige(a.id, sp.nr, { luecke: l })).toThrow();
  });
});

describe('Einspruch und Chips', () => {
  it('Einspruch gewinnt die Karte, wird richtig einsortiert, kostet einen Chip', () => {
    const { sp, a, b, c } = aufbau({ b: [1980, 1995] });
    sp.bestaetige(a.id, sp.nr, { luecke: 0 });
    sp.erhebeEinspruch(b.id, sp.nr, 2);
    expect(() => sp.erhebeEinspruch(c.id, sp.nr, 2)).toThrow(/schneller/);
    expect(() => sp.erhebeEinspruch(c.id, sp.nr, 0)).toThrow(/schon/);
    sp.erhebeEinspruch(c.id, sp.nr, 1);
    expect(sp.phase).toBe('EINSPRUCH');
    vi.advanceTimersByTime(REGELN.einspruchZeigenMs);
    expect(sp.phase).toBe('AUFLOESUNG');
    expect(b.karten.map((k) => k.jahr)).toEqual([1980, 1990, 1995]);
    expect([a.chips, b.chips, c.chips]).toEqual([2, 1, 1]);
  });
  it('liegt der aktive Spieler richtig, ist der Chip weg', () => {
    const { sp, a, b } = aufbau({ song: 1984 });
    sp.bestaetige(a.id, sp.nr, { luecke: 1 });
    sp.erhebeEinspruch(b.id, sp.nr, 2);
    vi.advanceTimersByTime(REGELN.einspruchMs);
    expect(st(sp).aufloesung).toMatchObject({ richtig: true, gewinner: a.id });
    expect(b.karten).toHaveLength(1);
    expect(b.chips).toBe(1);
  });
  it('gleiches Jahr: Von zwei richtigen Einsprüchen gewinnt der schnellere', () => {
    const { sp, a, b, c } = aufbau({ song: 1984 });
    sp.bestaetige(a.id, sp.nr, { luecke: 0 });
    sp.erhebeEinspruch(c.id, sp.nr, 2);
    sp.erhebeEinspruch(b.id, sp.nr, 1);
    vi.advanceTimersByTime(REGELN.einspruchZeigenMs);
    expect(st(sp).aufloesung!.gewinner).toBe(c.id);
  });
  it('hat niemand Chips, entfällt die Einspruchszeit', () => {
    const { sp, a, b, c } = aufbau();
    b.chips = c.chips = 0;
    sp.bestaetige(a.id, sp.nr, { luecke: 2 });
    expect(sp.phase).toBe('AUFLOESUNG');
  });
  it('Titel und Interpret geben einen Chip, höchstens fünf, auch bei falscher Position', () => {
    const x = aufbau();
    x.sp.bestaetige(x.a.id, x.sp.nr, { luecke: 0, titel: 'Tittel neu', interpret: 'band neu' });
    vi.advanceTimersByTime(REGELN.einspruchMs);
    expect(x.a.chips).toBe(3);
    const y = aufbau();
    y.a.chips = 5;
    y.sp.bestaetige(y.a.id, y.sp.nr, { luecke: 0, titel: 'Titel neu', interpret: 'Band neu' });
    vi.advanceTimersByTime(REGELN.einspruchMs);
    expect(y.a.chips).toBe(5);
    const z = aufbau();
    z.sp.bestaetige(z.a.id, z.sp.nr, { luecke: 0, titel: 'Titel neu', interpret: 'ganz falsch' });
    vi.advanceTimersByTime(REGELN.einspruchMs);
    expect(z.a.chips).toBe(2);
  });
  it('Überspringen kostet einen Chip und zieht neu', () => {
    const { sp, a } = aufbau();
    const nr = sp.nr;
    sp.ueberspringe(a.id, nr);
    expect(a.chips).toBe(1);
    expect(sp.phase).toBe('HOEREN');
    expect(sp.nr).toBe(nr + 1);
    expect(st(sp)).toMatchObject({ aktiv: a.id, uebersprungen: { id: 'neu' } });
    a.chips = 0;
    sp.tonLaeuft(sp.audio!); vi.advanceTimersByTime(REGELN.hoerenMs);
    expect(() => sp.ueberspringe(a.id, sp.nr)).toThrow(/Chip/);
  });
});

describe('Ende, Pause, Ausfälle', () => {
  it('Zielkarten erreicht: Sieg nach der Auflösung, danach neue Runde möglich', () => {
    const { sp, a } = aufbau({ ziel: 4 });
    sp.bestaetige(a.id, sp.nr, { luecke: 2 });
    vi.advanceTimersByTime(REGELN.einspruchMs);
    expect(sp.phase).toBe('AUFLOESUNG');
    sp.weiter(sp.nr);
    expect(st(sp)).toMatchObject({ phase: 'ENDE', sieger: [a.id] });
    sp.nochmal();
    expect(sp.phase).toBe('LOBBY');
    sp.starte();
    expect(sp.spieler.every((s) => s.karten.length === 1 && s.chips === 2)).toBe(true);
  });
  it('auch ein Einspruch kann das Spiel gewinnen', () => {
    const { sp, a, b } = aufbau({ ziel: 4, b: [1960, 1970, 1980] });
    sp.bestaetige(a.id, sp.nr, { luecke: 0 });
    sp.erhebeEinspruch(b.id, sp.nr, 2);
    vi.advanceTimersByTime(REGELN.einspruchMs + REGELN.aufloesungMs);
    expect(st(sp)).toMatchObject({ phase: 'ENDE', sieger: [b.id] });
  });
  it('leerer Stapel: die meisten Karten gewinnen', () => {
    const { sp, a } = aufbau();
    sp.stapel = [];
    sp.bestaetige(a.id, sp.nr, { luecke: 0 });
    vi.advanceTimersByTime(REGELN.einspruchMs);
    sp.weiter(sp.nr);
    expect(st(sp)).toMatchObject({ phase: 'ENDE', sieger: [a.id] });
  });
  it('Pause hält die Uhr an und sperrt Aktionen', () => {
    const { sp, a } = aufbau();
    vi.advanceTimersByTime(20_000);
    sp.setzePause('hand');
    vi.advanceTimersByTime(500_000);
    expect(st(sp).restMs).toBe(40_000);
    expect(() => sp.bestaetige(a.id, sp.nr, { luecke: 2 })).toThrow(/angehalten/);
    sp.setzePause(null);
    vi.advanceTimersByTime(39_999);
    expect(sp.phase).toBe('PLATZIEREN');
    vi.advanceTimersByTime(1);
    expect(sp.phase).toBe('EINSPRUCH');
  });
  it('kaputter Ton: neuer Song, nach drei Fehlern Pause', () => {
    const sp = new Spiel('TEST', viele);
    sp.tritBei('Anna'); sp.tritBei('Ben'); sp.starte();
    sp.tonKaputt(sp.audio!); sp.tonKaputt(sp.audio!);
    expect(sp.pause).toBe(null);
    sp.tonKaputt(sp.audio!);
    expect(sp.pause).toBe('ton');
    sp.setzePause(null);
    sp.tonLaeuft(sp.audio!);
    vi.advanceTimersByTime(REGELN.hoerenMs);
    expect(sp.phase).toBe('PLATZIEREN');
  });
  it('aktiver Spieler wird entfernt: der Nächste ist dran; bleibt einer übrig, ist Schluss', () => {
    const { sp, a, b, c } = aufbau();
    sp.entferne(a.id);
    expect(st(sp)).toMatchObject({ aktiv: b.id, phase: 'HOEREN' });
    sp.entferne(b.id);
    expect(st(sp)).toMatchObject({ phase: 'ENDE', sieger: [c.id] });
  });
  it('getrennter Platz kommt über den Namen zurück, Nachzügler steigen mit Startkarte ein', () => {
    const { sp, b } = aufbau();
    expect(() => sp.tritBei('Ben')).toThrow(/schon mit/);
    const d = sp.tritBei('Dora');
    expect([d.karten.length, d.chips, sp.spieler.at(-1)!.id]).toEqual([1, 2, d.id]);
    sp.setzeVerbunden(b.id, false);
    expect(sp.tritBei(' ben ').id).toBe(b.id);
  });
});

it('Die Lösung steht vor der Auflösung in keiner Sicht', () => {
  const { sp, a, b } = aufbau();
  sp.entwurf(a.id, sp.nr, { titel: 'geheimer tipp' });
  for (const sicht of [sp.sicht({ host: true }), sp.sicht({ spieler: a.id }), sp.sicht({ spieler: b.id })]) {
    const j = JSON.stringify(sicht);
    expect(j).not.toContain('Titel neu');
    expect(j).not.toContain('Band neu');
    expect(j).not.toContain('token');
  }
  expect(JSON.stringify(sp.sicht({ spieler: b.id }))).not.toContain('geheimer tipp');
  expect(JSON.stringify(sp.sicht({ host: true }))).not.toContain('geheimer tipp');
});

describe('Befunde der Prüfer', () => {
  it('ohne gelegte Karte dürfen die anderen trotzdem Einspruch erheben', () => {
    const { sp, b } = aufbau();
    vi.advanceTimersByTime(REGELN.platzierenMs);
    expect(sp.phase).toBe('EINSPRUCH');
    sp.erhebeEinspruch(b.id, sp.nr, 2);
    vi.advanceTimersByTime(REGELN.einspruchMs);
    expect(b.karten.map((k) => k.jahr)).toEqual([1980, 1990]);
  });
  it('schon beim Hören getippter Text zählt', () => {
    const { sp, a } = aufbau();
    sp.ueberspringe(a.id, sp.nr);
    sp.song = song(1990, 'neu');
    sp.entwurf(a.id, sp.nr, { titel: 'Titel neu', interpret: 'Band neu' });
    sp.tonLaeuft(sp.audio!);
    vi.advanceTimersByTime(REGELN.hoerenMs + REGELN.platzierenMs + REGELN.einspruchMs);
    expect(a.chips).toBe(2);
  });
  it('gleicher Name in der Lobby nimmt niemandem den Platz weg', () => {
    const sp = new Spiel('TEST', viele);
    const max = sp.tritBei('Max');
    sp.setzeVerbunden(max.id, false);
    expect(() => sp.tritBei('max')).toThrow(/schon/);
    expect(() => sp.tritBei('\u200b')).toThrow(/Namen ein/);
  });
  it('im Spiel bleibt das alte Handy nach einer Rückkehr über den Namen gültig', () => {
    const { sp, b } = aufbau();
    const alt = b.tokens[0]!;
    sp.setzeVerbunden(b.id, false);
    sp.tritBei('Ben');
    expect(b.tokens).toContain(alt);
    expect(b.tokens).toHaveLength(2);
  });
  it('wird der Sieger entfernt, gewinnt kein Geist', () => {
    const { sp, a, b, c } = aufbau({ ziel: 4 });
    sp.bestaetige(a.id, sp.nr, { luecke: 2 });
    vi.advanceTimersByTime(REGELN.einspruchMs);
    sp.weiter(sp.nr);
    sp.entferne(a.id);
    expect(st(sp).sieger).toEqual([b.id, c.id]);
  });
  it('Netzausfall verbraucht keine Songs', () => {
    const { sp } = aufbau();
    sp.ueberspringe(sp.sicht({ host: true }).aktiv!, sp.nr);
    const vorher = sp.stapel.length;
    for (let i = 0; i < 30; i++) { sp.tonKaputt(sp.audio!); sp.setzePause(null); }
    expect(sp.stapel.length).toBe(vorher);
  });
  it('wird der Aktive beim Einspruch entfernt, gibt es die Chips zurück', () => {
    const { sp, a, b, c } = aufbau();
    sp.bestaetige(a.id, sp.nr, { luecke: 0 });
    sp.erhebeEinspruch(b.id, sp.nr, 1);
    sp.entferne(a.id);
    expect([b.chips, c.chips]).toEqual([2, 2]);
    expect(st(sp).aktiv).toBe(b.id);
  });
  it('sind nur noch kaputte Songs übrig, endet das Spiel', () => {
    const { sp } = aufbau();
    sp.stapel = sp.stapel.slice(0, 3);
    sp.ueberspringe(st(sp).aktiv!, sp.nr);
    for (let i = 0; i < 10 && sp.phase !== 'ENDE'; i++) { sp.tonKaputt(sp.audio!); sp.setzePause(null); }
    expect(sp.phase).toBe('ENDE');
  });
  it('Namen: Unsichtbares zählt nicht, Emojis bleiben ganz', () => {
    const sp = new Spiel('TEST', viele);
    for (const n of ['\u3164', '\u2800', '\u115f']) expect(() => sp.tritBei(n)).toThrow(/Namen ein/);
    expect(sp.tritBei('12345678901😀x').name).toBe('12345678901😀');
  });
  it('getrennte Spieler bremsen den Einspruch nicht', () => {
    const { sp, a, b, c } = aufbau();
    sp.setzeVerbunden(c.id, false);
    sp.bestaetige(a.id, sp.nr, { luecke: 2 });
    sp.passe(b.id, sp.nr);
    expect(sp.phase).toBe('AUFLOESUNG');
  });
  it('Einstellungen gelten ganz oder gar nicht', () => {
    const sp = new Spiel('TEST', viele);
    expect(() => sp.setzeEinstellungen({ auswahl: { jahre: [1980], richtungen: [], sprache: 'alle' }, ziel: 99 })).toThrow();
    expect(sp.auswahl.jahre).toEqual([]);
    expect(st(sp).anzahl).toBe(60);
  });
  it('Sichern und Laden: gleicher Song von vorn, Chips zurück, angehalten', () => {
    const { sp, a, b } = aufbau();
    sp.song = viele[7]!;
    sp.bestaetige(a.id, sp.nr, { luecke: 0 });
    sp.erhebeEinspruch(b.id, sp.nr, 1);
    const neu = Spiel.lade(JSON.parse(JSON.stringify(sp.sichern())), viele, () => {});
    expect(neu).toMatchObject({ phase: 'HOEREN', pause: 'host', hostToken: sp.hostToken });
    expect(neu.song!.id).toBe(viele[7]!.id);
    expect(st(neu).aktiv).toBe(a.id);
    expect(neu.spieler.map((s) => s.chips)).toEqual([2, 2, 2]);
    neu.setzePause(null);
    neu.tonLaeuft(neu.audio!);
    vi.advanceTimersByTime(REGELN.hoerenMs);
    expect(neu.phase).toBe('PLATZIEREN');
  });
  it('Host gibt weiter, wenn der aktive Spieler fehlt', () => {
    const { sp, b } = aufbau();
    sp.gibWeiter(sp.nr);
    expect(st(sp)).toMatchObject({ aktiv: b.id, phase: 'HOEREN' });
    expect(sp.spieler).toHaveLength(3);
  });
});

describe('Wünsche nach dem ersten Spieleabend', () => {
  it('gleiches Jahr, beide Lücken passen: Nur wer zuerst gelegt hat, bekommt die Karte', () => {
    const { sp, a, b, c } = aufbau({ a: [2015, 2020], b: [1980], song: 2020 });
    sp.bestaetige(a.id, sp.nr, { luecke: 1 });
    sp.erhebeEinspruch(b.id, sp.nr, 2);
    sp.passe(c.id, sp.nr);
    vi.advanceTimersByTime(REGELN.einspruchMs);
    expect([a, b, c].map((s) => s.karten.length)).toEqual([3, 1, 1]);
    expect(b.chips).toBe(1);
    const host = st(sp);
    expect(host.aufloesung).toMatchObject({ gewinner: a.id, einsprueche: [{ spieler: b.id, richtig: true }] });
    expect(ausgang(host)).toMatchObject({ kopf: 'Richtig!', satz: 'Anna war zuerst da und behält die Karte.' });
    expect(ausgang(host, b.id)).toMatchObject({ gut: false, kopf: 'Zu spät!' });
  });
  it('zwei passende Einsprüche: der spätere geht leer aus und erfährt warum', () => {
    const { sp, a, b, c } = aufbau({ song: 1984 });
    sp.bestaetige(a.id, sp.nr, { luecke: 0 });
    sp.erhebeEinspruch(c.id, sp.nr, 2);
    sp.erhebeEinspruch(b.id, sp.nr, 1);
    vi.advanceTimersByTime(REGELN.einspruchZeigenMs);
    expect([a, b, c].map((s) => s.karten.length)).toEqual([3, 1, 2]);
    expect(ausgang(st(sp), b.id).satz).toContain('Cem war schneller');
  });
  it('leichter Chip: Titel oder Interpret reicht, beides zusammen gibt trotzdem nur einen', () => {
    const chips = (chipLeicht: boolean, titel: string, interpret: string) => {
      const { sp, a } = aufbau();
      sp.chipLeicht = chipLeicht;
      sp.bestaetige(a.id, sp.nr, { luecke: 0, titel, interpret });
      vi.advanceTimersByTime(REGELN.einspruchMs);
      return a.chips;
    };
    expect(chips(true, 'Titel neu', '')).toBe(3);
    expect(chips(true, '', 'Band neu')).toBe(3);
    expect(chips(true, 'Titel neu', 'Band neu')).toBe(3);
    expect(chips(true, 'falsch', 'daneben')).toBe(2);
    expect(chips(false, 'Titel neu', '')).toBe(2);
  });
  it('Songauswahl: Jahrzehnte, Richtung und Sprache lassen sich kombinieren', () => {
    const songs = [song(1955), song(1968), { ...song(1985), deutsch: true }, { ...song(1986), richtung: 'rock' as const }, { ...song(2021), richtung: 'rock' as const, deutsch: true }];
    const jahre = (jahre: number[], richtungen: Richtung[] = [], sprache: Sprache = 'alle') => waehleSongs(songs, { jahre, richtungen, sprache }).map((s) => s.jahr);
    expect(jahre([])).toHaveLength(5);
    expect(jahre([1960])).toEqual([1955, 1968]);
    expect(jahre([1960, 1980])).toEqual([1955, 1968, 1985, 1986]);
    expect(jahre([], ['rock'])).toEqual([1986, 2021]);
    expect(jahre([1980], ['rock'], 'deutsch')).toEqual([]);
    expect(jahre([], [], 'international')).toEqual([1955, 1968, 1986]);
  });
  it('Songauswahl: Unsinn wird abgelehnt, alles angekreuzt heißt alles, nur Passendes wird gespielt', () => {
    const sp = new Spiel('TEST', viele);
    const setze = (auswahl: unknown) => sp.setzeEinstellungen({ auswahl });
    for (const x of [null, 5, {}, { jahre: [1985], richtungen: [], sprache: 'alle' }, { jahre: [], richtungen: ['toString'], sprache: 'alle' }, { jahre: [], richtungen: [], sprache: 'toString' }]) expect(() => setze(x)).toThrow();
    expect(() => sp.setzeEinstellungen({ chipLeicht: 'ja' })).toThrow();
    setze({ jahre: [1960, 1970, 1980, 1990, 2000, 2010, 2020], richtungen: [], sprache: 'alle' });
    expect(sp.auswahl.jahre).toEqual([]);
    setze({ jahre: [1980], richtungen: [], sprache: 'alle' });
    expect(st(sp).anzahl).toBe(10);
    sp.tritBei('Anna'); sp.tritBei('Ben'); sp.starte();
    expect([sp.song!, ...sp.stapel, ...sp.spieler.flatMap((s) => s.karten)].every((s) => s.jahr >= 1980 && s.jahr < 1990)).toBe(true);
    const leer = new Spiel('TEST', viele);
    leer.tritBei('Anna'); leer.tritBei('Ben');
    leer.setzeEinstellungen({ auswahl: { jahre: [], richtungen: ['schlager'], sprache: 'alle' } });
    expect(() => leer.starte()).toThrow(/zu wenige/);
  });
  it('Einspruchszeit ist einstellbar', () => {
    const lobby = new Spiel('TEST', viele);
    expect(st(lobby).einspruchSek).toBe(10);
    for (const x of [0, 7, -5, '30', null, NaN]) expect(() => lobby.setzeEinstellungen({ einspruchSek: x })).toThrow();
    lobby.setzeEinstellungen({ einspruchSek: 30 });
    expect(st(lobby).einspruchSek).toBe(30);
    for (const sek of REGELN.einspruchZeiten) {
      const { sp, a } = aufbau();
      sp.einspruchSek = sek;
      sp.bestaetige(a.id, sp.nr, { luecke: 0, titel: '', interpret: '' });
      expect(st(sp)).toMatchObject({ phase: 'EINSPRUCH', dauerMs: sek * 1000 });
      vi.advanceTimersByTime(sek * 1000 - 1);
      expect(sp.phase).toBe('EINSPRUCH');
      vi.advanceTimersByTime(1);
      expect(sp.phase).toBe('AUFLOESUNG');
    }
  });
  it('Einstellungen überstehen Neustart und nächste Runde, alte Sicherungen laden weiter', () => {
    const sp = new Spiel('TEST', viele);
    sp.setzeEinstellungen({ chipLeicht: true, einspruchSek: 45, auswahl: { jahre: [1990], richtungen: [], sprache: 'alle' } });
    const d = JSON.parse(JSON.stringify(sp.sichern()));
    expect(st(Spiel.lade(d, viele, () => {}))).toMatchObject({ chipLeicht: true, einspruchSek: 45, anzahl: 10, auswahl: { jahre: [1990] } });
    delete d.auswahl; delete d.chipLeicht; delete d.einspruchSek;
    expect(st(Spiel.lade({ ...d, paket: 'alles' }, viele, () => {}))).toMatchObject({ chipLeicht: false, einspruchSek: 10, anzahl: 60 });
  });
});

describe('Pause und Ton vom Handy, Siegerlieder', () => {
  it('jedes Handy hält an und macht weiter, aber nicht bei anderen Gründen', () => {
    const { sp } = aufbau();
    sp.pausiere(true);
    expect(st(sp).pause).toBe('hand');
    sp.pausiere(true);
    sp.pausiere(false);
    expect(st(sp).pause).toBe(null);
    for (const grund of ['host', 'ton', 'leer'] as const) {
      sp.setzePause(grund);
      expect(() => sp.pausiere(false)).toThrow(/Bildschirm/);
      sp.pausiere(true);
      expect(sp.pause).toBe(grund);
      sp.setzePause(null);
    }
    expect(() => new Spiel('TEST', viele).pausiere(true)).toThrow(/kein Spiel/);
  });
  it('stumm gilt für alle und übersteht den Neustart', () => {
    const { sp, b } = aufbau();
    expect(st(sp).stumm).toBe(false);
    sp.setzeStumm(true);
    expect(sp.sicht({ spieler: b.id }).stumm).toBe(true);
    expect(st(Spiel.lade(JSON.parse(JSON.stringify(sp.sichern())), viele, () => {})).stumm).toBe(true);
  });
  /** A holt der Reihe nach 1990 und 1991 selbst */
  function sieg() {
    const { sp, a, b } = aufbau({ a: [1961, 1999], ziel: 4 });
    a.geholt = [];
    for (const jahr of [1990, 1991]) {
      sp.song = song(jahr);
      if (sp.phase === 'HOEREN') { sp.tonLaeuft(sp.audio!); vi.advanceTimersByTime(REGELN.hoerenMs); }
      sp.bestaetige(a.id, sp.nr, { luecke: a.karten.length - 1 });
      vi.advanceTimersByTime(REGELN.einspruchMs);
      sp.weiter(sp.nr);
      while (sp.phase !== 'ENDE' && st(sp).aktiv !== a.id) sp.gibWeiter(sp.nr);
    }
    return { sp, a, b };
  }
  it('am Ende laufen die geholten Songs des Siegers im Kreis, ohne die Startkarten', () => {
    const { sp, a, b } = sieg();
    expect(st(sp)).toMatchObject({ phase: 'ENDE', sieger: [a.id], siegerlied: 's1990' });
    const erstes = sp.audio!;
    expect(sp.naechster!.id).toBe('s1991');
    sp.naechstesSiegerlied('falscher Schlüssel');
    expect(st(sp).siegerlied).toBe('s1990');
    sp.naechstesSiegerlied(erstes);
    expect(st(sp).siegerlied).toBe('s1991');
    sp.naechstesSiegerlied(erstes);
    expect(st(sp).siegerlied).toBe('s1991');
    sp.naechstesSiegerlied(sp.audio!);
    expect(st(sp).siegerlied).toBe('s1990');
    // Das Handy erfährt weder den Schlüssel noch die interne Liste
    const handy = sp.sicht({ spieler: b.id });
    expect(handy.audio).toBeUndefined();
    expect(handy.spieler[0]).not.toHaveProperty('geholt');
    expect(st(Spiel.lade(JSON.parse(JSON.stringify(sp.sichern())), viele, () => {}))).toMatchObject({ phase: 'ENDE', siegerlied: 's1990' });
    sp.nochmal();
    expect(st(sp)).toMatchObject({ phase: 'LOBBY', siegerlied: null, audio: null });
  });
  it('hat der Sieger nichts geholt, gibt es kein Siegerlied, und alte Sicherungen laden weiter', () => {
    const { sp } = aufbau();
    sp.stapel = [];
    sp.gibWeiter(sp.nr);
    expect(st(sp)).toMatchObject({ phase: 'ENDE', siegerlied: null, audio: null });
    const d = JSON.parse(JSON.stringify(sp.sichern()));
    delete d.stumm;
    for (const s of d.spieler) delete s.geholt;
    expect(st(Spiel.lade(d, viele, () => {}))).toMatchObject({ phase: 'ENDE', stumm: false, siegerlied: null });
  });
});

describe('Songs nachhören, Name, Takt', () => {
  /** Drei Züge zu Ende gespielt: A legt richtig, B überspringt, C verpasst */
  function runde() {
    const { sp, a, b } = aufbau({ a: [1961, 1999] });
    const ids: string[] = [];
    // Der Song aus aufbau() ist nicht aus der Liste: neu ziehen
    sp.gibWeiter(sp.nr);
    for (let i = 0; i < 3; i++) {
      sp.tonLaeuft(sp.audio!);
      ids.push(sp.song!.id);
      vi.advanceTimersByTime(REGELN.hoerenMs);
      sp.bestaetige(st(sp).aktiv!, sp.nr, { luecke: 0 });
      vi.advanceTimersByTime(REGELN.einspruchMs);
      expect(st(sp).verlauf).toEqual([]);
      sp.weiter(sp.nr);
    }
    // Dieser ist gezogen, war aber nie zu hören
    sp.stapel = [];
    sp.gibWeiter(sp.nr);
    expect(sp.phase).toBe('ENDE');
    return { sp, a, b, ids: ['neu', ...ids] };
  }
  it('die Liste zeigt am Ende alle gehörten Songs in ihrer Reihenfolge, auch auf dem Handy und nach einem Neustart', () => {
    const { sp, b, ids } = runde();
    expect(st(sp).verlauf.map((k) => k.id)).toEqual(ids);
    expect(sp.sicht({ spieler: b.id }).verlauf.map((k) => k.id)).toEqual(ids);
    const d = JSON.parse(JSON.stringify(sp.sichern()));
    expect(st(Spiel.lade(d, viele, () => {})).verlauf.map((k) => k.id)).toEqual(ids.slice(1));
    delete d.verlauf;
    expect(st(Spiel.lade(d, viele, () => {})).verlauf).toEqual([]);
    sp.nochmal();
    sp.starte();
    sp.stapel = [];
    sp.gibWeiter(sp.nr);
    expect(st(sp).verlauf).toEqual([]);
  });
  it('ein ausgesuchter Song läuft, danach geht es in der Liste weiter, und Anhalten bleibt angehalten', () => {
    const { sp, ids } = runde();
    sp.setzeStumm(true);
    sp.spieleLied(ids[2]!, true);
    expect(st(sp)).toMatchObject({ siegerlied: ids[2], stumm: false, liedAus: false });
    sp.naechstesSiegerlied(sp.audio!);
    expect(st(sp).siegerlied).toBe(ids[3]);
    sp.naechstesSiegerlied(sp.audio!);
    expect(st(sp).siegerlied).toBe(ids[0]);
    sp.setzeLiedAus(true);
    expect(st(sp).liedAus).toBe(true);
    sp.setzeLiedAus(false);
    expect(st(sp).liedAus).toBe(false);
    const vorher = sp.audio;
    expect(() => sp.spieleLied('gibt es nicht', true)).toThrow(/gibt es hier nicht/);
    expect(sp.audio).toBe(vorher);
  });
  it('auch die Startkarte des Siegers lässt sich anhören, die Karten der anderen nicht über diesen Weg', () => {
    const { sp, a, b } = aufbau({ ziel: 4 });
    a.karten[0] = song(1965);
    b.karten[0] = song(1966);
    sp.stapel = [];
    sp.gibWeiter(sp.nr);
    expect(st(sp).sieger).toEqual([a.id]);
    sp.spieleLied('s1965', false);
    expect(st(sp).siegerlied).toBe('s1965');
    expect(() => sp.spieleLied('s1966', false)).toThrow();
    // Der Sieger hat nichts geholt: Danach kommt wieder die Lobbymusik
    sp.naechstesSiegerlied(sp.audio!);
    expect(st(sp)).toMatchObject({ siegerlied: null, audio: null });
  });
  it('aussuchen geht erst am Ende', () => {
    const { sp } = aufbau();
    expect(() => sp.spieleLied('neu', true)).toThrow(/erst am Ende/);
    sp.setzeLiedAus(true);
    expect(st(sp).liedAus).toBe(false);
  });
  it('der Name lässt sich in der Lobby ändern, aber nicht doppelt, leer oder im Spiel', () => {
    const sp = new Spiel('TEST', viele);
    const a = sp.tritBei('Anna'), b = sp.tritBei('Ben');
    sp.benenne(b.id, '  Benni  ');
    expect(b.name).toBe('Benni');
    sp.benenne(b.id, 'BENNI');
    expect(b.name).toBe('BENNI');
    expect(() => sp.benenne(b.id, 'anna')).toThrow(/gibt es schon/);
    expect(() => sp.benenne(b.id, ' ')).toThrow(/Namen ein/);
    expect(b.name).toBe('BENNI');
    sp.starte();
    expect(() => sp.benenne(a.id, 'Neu')).toThrow(/vor dem Spiel/);
  });
  it('die Lichter finden den Beat eines Songs und bleiben bis zum Schluss darauf', () => {
    // 28 Sekunden mit 117 Schlägen je Minute, der erste nach 0,3 Sekunden, dazu Rauschen
    const rate = 11025, T = 60 / 117, ton = new Float32Array(28 * rate);
    for (let i = 0; i < ton.length; i++) {
      const t = i / rate - 0.3, seit = ((t % T) + T) % T;
      ton[i] = Math.sin(2 * Math.PI * 70 * seit) * Math.exp(-seit * 14) * 0.8 + Math.sin(i * 12.9898) * 0.02;
    }
    const b = findeBeat(ton, rate)!;
    expect(b.laenge).toBeCloseTo(T, 2);
    for (let t = b.start; t < 28; t += b.laenge) {
      const daneben = ((((t - 0.3) % T) + T) % T);
      expect(Math.min(daneben, T - daneben)).toBeLessThan(0.05);
    }
    expect(findeBeat(new Float32Array(rate * 10), rate)).toBeNull();
  });
});

describe('Scratch, wenn der Song von vorn beginnt', () => {
  const rate = 8000, song = Float32Array.from({ length: 30 * rate }, (_, i) => 0.3 * Math.sin((i / rate) * 2 * Math.PI * (200 + 10 * (i / rate))));
  const [ton] = scratchTon([song], rate);

  it('schließt vorn und hinten ohne Sprung an den Song an', () => {
    expect(ton).toHaveLength(Math.round(SCRATCH * rate));
    expect(Math.abs(ton![0]! - song[(30 - VORLAUF) * rate]!)).toBeLessThan(0.02);
    const e = ton!.length - 1;
    for (const zurueck of [0, 1, 2, 3]) expect(Math.abs(ton![e - zurueck]! - song[Math.round((SCRATCH - VORLAUF) * rate) - zurueck]!)).toBeLessThan(0.08);
  });
  it('dreht deutlich zurück und bleibt im erlaubten Pegel', () => {
    let weg = 0;
    for (let u = 0; u < SCRATCH; u += 0.001) weg += scratchTempo(u) * 0.001;
    expect(weg).toBeLessThan(-2);
    expect(Math.max(...ton!.map(Math.abs))).toBeLessThanOrEqual(1);
    expect(ton!.every(Number.isFinite)).toBe(true);
  });
  it('verträgt sehr kurze und stille Songs', () => {
    expect(scratchTon([new Float32Array(100)], rate)[0]!.every((w) => w === 0)).toBe(true);
  });
});
