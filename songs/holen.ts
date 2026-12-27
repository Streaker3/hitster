/** Sucht zu jedem Song aus liste.txt die Hörprobe bei iTunes und schreibt server/songs.json.
 *  Läuft langsam (rund 20 Anfragen pro Minute erlaubt) und kann jederzeit abgebrochen und fortgesetzt werden.
 *  `npm run songs -- --neu` fragt alles neu ab. */
import fs from 'node:fs';
import { leseListe, type ListenSong } from './liste';
import { richtungen } from './richtung';
import { normalisiere, abstand } from '../shared/text';

const ZWISCHEN = new URL('./itunes.json', import.meta.url);
const ZIEL = new URL('../server/songs.json', import.meta.url);
const warte = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
interface Treffer { trackId: number; previewUrl: string; artworkUrl100: string; trackName: string; artistName: string; collectionName: string; releaseDate: string; primaryGenreName?: string; punkte?: number }

const SCHLECHT = /karaoke|\brmx\b|\breprise\b|neuaufnahme|tribute|made famous|in the style|cover|instrumental|re-?record|\blive\b|remix|\bmix\b|acoustic|akustik|unplugged|demo|sped up|slowed|orchestr|symphon|lullaby|8.bit|\bversion\b|\bedit\b|a cappella|playback|session|\bduets?\b/i;
/** Diese Zusätze bezeichnen meist genau die bekannte Fassung, außer davor steht noch der Name eines Remixers */
const HARMLOS = /([([]|- )\s*(radio|single|original|album|7"|7 inch)\s*(mix|edit|version)/gi;
const MINDESTENS = 5;

function bewerte(s: ListenSong, t: Treffer): number {
  // Vereinzelt fehlen Hörprobe oder Datum
  if (!t.previewUrl || !t.releaseDate) return -99;
  const titel = normalisiere(t.trackName.replace(/\([^)]*\)|\[[^\]]*\]| - .*$/g, ' '));
  const ziele = [s.titel, ...s.titelAuch].flatMap((x) => [normalisiere(x), normalisiere(x.replace(/\([^)]*\)/g, ' '))]).filter(Boolean);
  const voll = normalisiere(t.trackName);
  const dT = Math.min(...ziele.flatMap((z) => [abstand(titel, z), abstand(voll, z)]));
  const namen = [s.interpret, ...s.interpretAuch].map(normalisiere).sort((a, b) => b.length - a.length);
  const wer = t.artistName.split(/\s*(?:,|&|\bfeat\.?|\bx\b|\bwith\b)\s+/i).map(normalisiere);
  const a = normalisiere(t.artistName);
  if (!namen.some((n) => n === a || wer.includes(n) || (n.length > 3 && (a.includes(n) || n.includes(a)))) || dT > Math.max(1, ziele[0]!.length * 0.25)) return -99;
  let p = 10 - dT;
  // Duett oder Neuaufnahme mit jemandem, der nicht in der Liste steht
  if (wer.length > 1 && wer.some((w) => w && !namen.some((n) => n.includes(w) || w.includes(n)))) p -= 3;
  const eigen = `${s.titel} ${s.titelAuch.join(' ')}`;
  if (SCHLECHT.test(t.trackName.replace(HARMLOS, '')) && !SCHLECHT.test(eigen)) p -= 6;
  if (SCHLECHT.test((t.collectionName ?? '').replace(HARMLOS, ''))) p -= 3;
  p -= Math.min(4, Math.abs(Number(t.releaseDate.slice(0, 4)) - s.jahr) * 0.4);
  return p;
}

async function suche(begriff: string, land: string): Promise<Treffer[]> {
  for (let versuch = 0; versuch < 6; versuch++) {
    const u = `https://itunes.apple.com/search?${new URLSearchParams({ term: begriff, entity: 'song', limit: '25', country: land })}`;
    const r = await fetch(u).catch(() => null);
    await warte(3100);
    if (r?.ok) return ((await r.json()) as { results: Treffer[] }).results;
    console.log(`  Pause (${r?.status ?? 'kein Netz'})`);
    await warte(20000 * (versuch + 1));
  }
  throw new Error('iTunes antwortet nicht');
}

const liste = leseListe();
const doppelt = liste.filter((s, i) => liste.findIndex((x) => x.id === s.id) !== i);
if (doppelt.length) throw new Error('Doppelt in liste.txt: ' + doppelt.map((s) => s.id).join(', '));

const cache: Record<string, Treffer | null> =
  !process.argv.includes('--neu') && fs.existsSync(ZWISCHEN) ? JSON.parse(fs.readFileSync(ZWISCHEN, 'utf8')) : {};

function schreibe() {
  fs.writeFileSync(ZWISCHEN, JSON.stringify(cache, null, 1));
  const da = liste.filter((s) => cache[s.id]);
  const richtung = richtungen(da.map((s) => ({ interpret: s.interpret, genre: cache[s.id]!.primaryGenreName })));
  const fertig = da.map((s, i) => {
    const t = cache[s.id]!;
    return { ...s, richtung: richtung[i], audioUrl: t.previewUrl, cover: t.artworkUrl100.replace('100x100', '300x300'), itunesId: t.trackId };
  });
  fs.writeFileSync(ZIEL, JSON.stringify(fertig, null, 1));
  return fertig.length;
}

/** Von Hand gewählte Aufnahmen: Song-ID → iTunes-Track-ID */
const VON_HAND: Record<string, number> = JSON.parse(fs.readFileSync(new URL('./auswahl.json', import.meta.url), 'utf8'));
const offen = Object.entries(VON_HAND).filter(([id, trackId]) => cache[id]?.trackId !== trackId && liste.some((s) => s.id === id));
if (offen.length) {
  // Eine Sammelabfrage für alle, das schont das Limit
  const r = await fetch(`https://itunes.apple.com/lookup?id=${offen.map(([, t]) => t).join(',')}&country=DE`);
  await warte(3100);
  const gefunden = ((await r.json()) as { results: Treffer[] }).results;
  for (const [id, trackId] of offen) {
    const t = gefunden.find((x) => x.trackId === trackId);
    if (t?.previewUrl) {
      cache[id] = { trackId, previewUrl: t.previewUrl, artworkUrl100: t.artworkUrl100, trackName: t.trackName, artistName: t.artistName, collectionName: t.collectionName, releaseDate: t.releaseDate, primaryGenreName: t.primaryGenreName, punkte: 10 };
      console.log(`Von Hand: ${id} → ${t.artistName} – ${t.trackName} / ${t.collectionName} ${t.releaseDate.slice(0, 4)}`);
    } else console.log('Von Hand gewählt, aber nicht gefunden:', id);
  }
}

/* Älteren Einträgen im Zwischenspeicher fehlt die Musikrichtung */
const ohneRichtung = Object.values(cache).filter((t): t is Treffer => !!t && !t.primaryGenreName);
for (let i = 0; i < ohneRichtung.length; i += 150) {
  const teil = ohneRichtung.slice(i, i + 150);
  for (const land of ['DE', 'US']) {
    const offen = teil.filter((t) => !t.primaryGenreName);
    if (!offen.length) break;
    const r = await fetch(`https://itunes.apple.com/lookup?id=${offen.map((t) => t.trackId).join(',')}&country=${land}`);
    await warte(3100);
    if (!r.ok) { console.log(`Musikrichtung: iTunes antwortet mit ${r.status}`); continue; }
    for (const g of ((await r.json()) as { results: Treffer[] }).results) for (const t of offen) if (t.trackId === g.trackId) t.primaryGenreName = g.primaryGenreName;
  }
}

let n = 0;
for (const s of liste) {
  n++;
  if (s.id in cache) continue;
  let bester: Treffer | null = null;
  for (const [begriff, land] of [[`${s.interpret} ${s.titel}`, 'DE'], [`${s.interpretAuch[0] ?? s.interpret} ${s.titelAuch[0] ?? s.titel.replace(/\([^)]*\)/g, '')}`, 'DE'], [`${s.interpret} ${s.titel}`, 'US']] as const) {
    const liste2 = (await suche(begriff, land)).map((t) => ({ ...t, punkte: bewerte(s, t) })).sort((a, b) => b.punkte - a.punkte);
    if (liste2[0] && liste2[0].punkte > (bester?.punkte ?? -50)) bester = liste2[0];
    if ((bester?.punkte ?? 0) >= 8) break;
  }
  if (bester && bester.punkte! < MINDESTENS) {
    console.log(`  verworfen: ${bester.trackName} / ${bester.artistName} / ${bester.collectionName} ${bester.releaseDate.slice(0, 4)} id=${bester.trackId} [${bester.punkte!.toFixed(1)}]`);
    bester = null;
  }
  cache[s.id] = bester && { trackId: bester.trackId, previewUrl: bester.previewUrl, artworkUrl100: bester.artworkUrl100, trackName: bester.trackName, artistName: bester.artistName, collectionName: bester.collectionName, releaseDate: bester.releaseDate, primaryGenreName: bester.primaryGenreName, punkte: bester.punkte };
  console.log(`${n}/${liste.length} ${bester ? '✓' : '✗ FEHLT'} ${s.interpret} – ${s.titel} (${s.jahr})${bester ? ` → ${bester.trackName} / ${bester.collectionName} ${bester.releaseDate.slice(0, 4)} [${bester.punkte!.toFixed(1)}]` : ''}`);
  schreibe();
}
console.log(`Fertig: ${schreibe()} von ${liste.length} Songs in server/songs.json`);
