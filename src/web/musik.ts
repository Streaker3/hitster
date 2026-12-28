import type { Song } from '../../shared/typen';
import type { Spiel } from '../../server/spiel';

/** Holt die Hörproben im Browser des großen Bildschirms, mit denselben Fristen wie server/audio.ts */
const STILLE = 6000;
const HOECHSTENS = 20_000;
class ZuLangsam extends Error {}

const speicher = new Map<string, Promise<string>>();
let spiel: Spiel | null = null;

async function lade(url: string): Promise<string> {
  const ab = new AbortController();
  const zuLangsam = () => ab.abort(new ZuLangsam('Hörprobe: zu langsam'));
  const ende = setTimeout(zuLangsam, HOECHSTENS);
  let still = setTimeout(zuLangsam, STILLE);
  const teile: Uint8Array<ArrayBuffer>[] = [];
  try {
    const r = await fetch(url, { signal: ab.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok || !r.body) throw new Error(`Hörprobe: ${r.status}`);
    const leser = r.body.getReader();
    for (;;) {
      const { done, value } = await leser.read();
      if (done) break;
      teile.push(value as Uint8Array<ArrayBuffer>);
      clearTimeout(still);
      still = setTimeout(zuLangsam, STILLE);
    }
  } catch (e) {
    // Safari wirft beim Abbrechen seinen eigenen Fehler
    throw ab.signal.aborted ? ab.signal.reason : e;
  } finally {
    clearTimeout(ende);
    clearTimeout(still);
  }
  const musik = new Blob(teile, { type: 'audio/mp4' });
  if ((await musik.slice(4, 8).text()) !== 'ftyp') throw new Error('Hörprobe: keine Musikdatei');
  return URL.createObjectURL(musik);
}

async function besorge(song: Song): Promise<string> {
  try {
    return await lade(song.audioUrl);
  } catch (e) {
    // Apple tauscht Adressen gelegentlich aus: einmal frisch nachschlagen
    if (!song.itunesId || e instanceof ZuLangsam) throw e;
    const r = await fetch(`https://itunes.apple.com/lookup?id=${song.itunesId}&country=DE`, { signal: AbortSignal.timeout(STILLE), referrerPolicy: 'no-referrer' });
    const neu = ((await r.json()) as { results?: { previewUrl?: string }[] }).results?.[0]?.previewUrl;
    if (!neu || neu === song.audioUrl) throw e;
    song.audioUrl = neu;
    return lade(neu);
  }
}

function hoerprobe(song: Song): Promise<string> {
  let p = speicher.get(song.id);
  if (!p) {
    p = besorge(song);
    p.catch(() => speicher.delete(song.id));
    speicher.set(song.id, p);
    if (speicher.size > 6) {
      const [id, alt] = speicher.entries().next().value!;
      speicher.delete(id);
      alt.then((u) => URL.revokeObjectURL(u), () => {});
    }
  }
  else {
    // Wieder gefragt: kommt nach hinten, vorn fliegt raus
    speicher.delete(song.id);
    speicher.set(song.id, p);
  }
  return p;
}

/** Erst den laufenden Song laden, dann den nächsten, damit nach „Weiter“ keine Pause entsteht */
export function halteBereit(s: Spiel) {
  spiel = s;
  const { naechster } = s;
  if (s.song) hoerprobe(s.song).then(() => naechster && hoerprobe(naechster)).catch(() => {});
}

/** Adresse der Hörprobe zum Schlüssel aus dem Stand. Klappt es nicht, weiß das Spiel gleich Bescheid. */
export async function holeTon(audio: string): Promise<string | null> {
  const s = spiel;
  if (!s?.song || s.audio !== audio) return null;
  try {
    return await hoerprobe(s.song);
  } catch (e) {
    if (s.audio !== audio) return null;
    if (e instanceof ZuLangsam) s.setzePause('ton');
    else s.tonKaputt(audio);
    return null;
  }
}
