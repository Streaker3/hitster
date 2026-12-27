/** Vergleicht die Jahre aus liste.txt mit MusicBrainz (früheste Veröffentlichung) und iTunes und listet Abweichungen.
 *  Ändert nichts: Abweichungen bitte von Hand beurteilen, weil auch die Datenbanken Fehler haben. */
import fs from 'node:fs';
import { leseListe } from './liste';
import { normalisiere } from '../shared/text';

const ZWISCHEN = new URL('./musicbrainz.json', import.meta.url);
const mb: Record<string, { jahr: number | null }> = fs.existsSync(ZWISCHEN) ? JSON.parse(fs.readFileSync(ZWISCHEN, 'utf8')) : {};
const itunesDatei = new URL('./itunes.json', import.meta.url);
const itunes: Record<string, { releaseDate: string } | null> = fs.existsSync(itunesDatei) ? JSON.parse(fs.readFileSync(itunesDatei, 'utf8')) : {};
const warte = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const sauber = (s: string) => s.replace(/["\\]/g, ' ').trim();

for (const s of leseListe()) {
  if (s.id in mb) continue;
  const titel = [s.titel, ...s.titelAuch].map((t) => `recording:"${sauber(t)}"`).join(' OR ');
  const wer = [s.interpret, ...s.interpretAuch].map((t) => `artist:"${sauber(t)}"`).join(' OR ');
  const u = `https://musicbrainz.org/ws/2/recording?${new URLSearchParams({ query: `(${titel}) AND (${wer})`, fmt: 'json', limit: '100' })}`;
  let r: Response | null = null;
  for (let i = 0; i < 12 && !r?.ok; i++) {
    r = await fetch(u, { headers: { 'User-Agent': 'songjahr-pruefung/1.0' } }).catch(() => null);
    await warte(r?.ok ? 1100 : 2500);
  }
  if (!r?.ok) { console.log('übersprungen', s.id); continue; }
  const d = (await r.json()) as { recordings: { title: string; 'first-release-date'?: string }[] };
  const ziele = [s.titel, ...s.titelAuch].flatMap((t) => [normalisiere(t), normalisiere(t.replace(/\([^)]*\)/g, ' '))]);
  const jahre = d.recordings
    .filter((x) => ziele.includes(normalisiere(x.title)) || ziele.includes(normalisiere(x.title.replace(/\([^)]*\)/g, ' '))))
    .map((x) => Number(x['first-release-date']?.slice(0, 4)))
    .filter((j) => j > 1900);
  mb[s.id] = { jahr: jahre.length ? Math.min(...jahre) : null };
  fs.writeFileSync(ZWISCHEN, JSON.stringify(mb, null, 1));
}

console.log('\nAbweichungen (Liste | MusicBrainz | iTunes):');
for (const s of leseListe()) {
  const m = mb[s.id]?.jahr ?? null;
  const i = itunes[s.id] ? Number(itunes[s.id]!.releaseDate.slice(0, 4)) : null;
  if ((m && m !== s.jahr) || (i && i < s.jahr)) console.log(`${s.jahr} | ${m ?? '–'} | ${i ?? '–'}  ${s.interpret} – ${s.titel}`);
}
