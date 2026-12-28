import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Song } from '../shared/typen';

/** Holt die Hörproben über den eigenen Server. So sieht der Host-Browser keine Adresse, die den Song verrät,
 *  und die nächste Hörprobe liegt schon bereit. Es bleiben nur wenige Ausschnitte kurz im Speicher. */
const speicher = new Map<string, Promise<Buffer>>();

/** Kommt so lange gar nichts an, hängt das Internet */
const STILLE = 6000;
/** Länger wartet niemand auf einen Song, auch wenn es noch tröpfelt */
const HOECHSTENS = 20_000;
/** Das Internet ist zu langsam oder hängt. Der nächste Song hätte dasselbe Problem. */
export class ZuLangsam extends Error {}

async function lade(url: string): Promise<Buffer> {
  const ab = new AbortController();
  const zuLangsam = () => ab.abort(new ZuLangsam('Hörprobe: zu langsam'));
  const ende = setTimeout(zuLangsam, HOECHSTENS);
  let still = setTimeout(zuLangsam, STILLE);
  const teile: Buffer[] = [];
  try {
    const r = await fetch(url, { signal: ab.signal });
    if (!r.ok || !r.body) throw new Error(`Hörprobe: ${r.status}`);
    for await (const teil of r.body) {
      teile.push(Buffer.from(teil));
      clearTimeout(still);
      still = setTimeout(zuLangsam, STILLE);
    }
  } finally {
    clearTimeout(ende);
    clearTimeout(still);
  }
  const daten = Buffer.concat(teile);
  // Anmeldeseiten von Hotel- oder Gäste-WLANs antworten mit 200 und HTML
  if (daten.subarray(4, 8).toString('latin1') !== 'ftyp') throw new Error('Hörprobe: keine Musikdatei');
  return daten;
}

async function besorge(song: Song): Promise<Buffer> {
  try {
    return await lade(song.audioUrl);
  } catch (e) {
    // Apple tauscht Adressen gelegentlich aus: einmal frisch nachschlagen
    if (!song.itunesId || e instanceof ZuLangsam) throw e;
    const r = await fetch(`https://itunes.apple.com/lookup?id=${song.itunesId}&country=DE`, { signal: AbortSignal.timeout(STILLE) });
    const neu = ((await r.json()) as { results?: { previewUrl?: string }[] }).results?.[0]?.previewUrl;
    if (!neu || neu === song.audioUrl) throw e;
    song.audioUrl = neu;
    return lade(neu);
  }
}

export function hoerprobe(song: Song): Promise<Buffer> {
  let p = speicher.get(song.id);
  if (!p) {
    p = besorge(song);
    p.catch(() => speicher.delete(song.id));
    speicher.set(song.id, p);
    if (speicher.size > 12) speicher.delete(speicher.keys().next().value!);
  }
  else {
    // Wieder gefragt: kommt nach hinten, vorn fliegt raus
    speicher.delete(song.id);
    speicher.set(song.id, p);
  }
  return p;
}

export async function sendeAudio(song: Song, req: IncomingMessage, res: ServerResponse, zuLangsam: () => void) {
  let daten: Buffer;
  try {
    daten = await hoerprobe(song);
  } catch (e) {
    if (e instanceof ZuLangsam) zuLangsam();
    res.writeHead(502).end();
    return;
  }
  const kopf = { 'content-type': 'audio/mp4', 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (m && (m[1] || m[2])) {
    const von = m[1] ? Number(m[1]) : Math.max(0, daten.length - Number(m[2]));
    const bis = m[1] && m[2] ? Math.min(Number(m[2]), daten.length - 1) : daten.length - 1;
    if (von > bis) {
      res.writeHead(416, { 'content-range': `bytes */${daten.length}` }).end();
      return;
    }
    res.writeHead(206, { ...kopf, 'content-range': `bytes ${von}-${bis}/${daten.length}`, 'content-length': bis - von + 1 });
    res.end(daten.subarray(von, bis + 1));
    return;
  }
  res.writeHead(200, { ...kopf, 'content-length': daten.length });
  res.end(daten);
}
