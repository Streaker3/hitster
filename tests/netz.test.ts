import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { expect, it } from 'vitest';
import { geraet, offen, ordner, server } from './hilfe';

it('Funklöcher: Beitritt, Platztausch, leerer Raum', { timeout: 20_000 }, async () => {
  await server(4392);
  const h = geraet();
  const r = await h.ruf('host:neu');
  // Antwort ging verloren, der Bildschirm fragt noch mal: gleicher Raum
  expect(await h.ruf('host:neu')).toMatchObject({ code: r.code, token: r.token });

  const kennung = 'k'.repeat(32);
  const a1 = geraet();
  const erst = await a1.ruf('spieler:beitreten', { code: r.code, name: 'Anna', kennung });
  a1.zu();
  const a2 = geraet();
  expect(await a2.ruf('spieler:beitreten', { code: r.code, name: 'Anna', kennung })).toMatchObject({ ok: true, id: erst.id });
  const fremd = await geraet().ruf('spieler:beitreten', { code: r.code, name: 'Anna', kennung: 'x'.repeat(32) });
  expect(fremd.ok).toBe(false);

  const b = geraet();
  const platzB = await b.ruf('spieler:beitreten', { code: r.code, name: 'Ben', kennung: 'b'.repeat(32) });
  await h.ruf('host:start');

  // Kein Handy mehr da: anhalten. Kommt eins zurück: weiter.
  a2.zu();
  b.zu();
  await expect.poll(() => h.stand?.pause).toBe('leer');
  const b2 = geraet();
  const neu = await b2.ruf('spieler:beitreten', { code: r.code, name: 'Ben', kennung: 'n'.repeat(32) });
  expect(neu).toMatchObject({ ok: true, id: platzB.id });
  await expect.poll(() => h.stand?.pause).toBe(null);

  // Das alte Handy wirft das neue nicht von selbst hinaus, nur auf Wunsch
  const b3 = geraet();
  expect((await b3.ruf('spieler:zurueck', { code: r.code, token: platzB.token })).ok).toBe(false);
  await expect.poll(() => b3.ersetzt).toBe(true);
  expect(b2.ersetzt).toBe(false);
  expect((await b3.ruf('spieler:zurueck', { code: r.code, token: platzB.token, holen: true })).ok).toBe(true);
  await expect.poll(() => b2.ersetzt).toBe(true);
});

it('hängendes Internet: nach 6 s anhalten, derselbe Song bleibt dran', { timeout: 20_000 }, async () => {
  let haengt = true;
  const quelle = http.createServer((_, res) => {
    const d = Buffer.alloc(3000);
    d.write('ftyp', 4, 'latin1');
    if (haengt) res.write(d.subarray(0, 100));
    else res.end(d);
  }).listen(44192);
  offen.push(() => { quelle.closeAllConnections(); quelle.close(); });
  const songs = JSON.parse(fs.readFileSync('server/songs.json', 'utf8')).slice(0, 40).map((s: object) => ({ ...s, audioUrl: 'http://localhost:44192/x' }));
  const datei = path.join(ordner, 'songs.json');
  fs.writeFileSync(datei, JSON.stringify(songs));
  await server(4392, { SONGS: datei });
  const h = geraet();
  const r = await h.ruf('host:neu');
  for (const name of ['Anna', 'Ben']) await geraet().ruf('spieler:beitreten', { code: r.code, name });
  await h.ruf('host:start');
  const { audio, uebrig } = h.stand!;
  const hole = () => fetch(`http://localhost:4392/audio/${r.code}/${audio}`);
  expect((await hole()).status).toBe(502);
  await expect.poll(() => h.stand!.pause).toBe('ton');
  expect(h.stand).toMatchObject({ audio, uebrig });
  haengt = false;
  await h.ruf('host:pause', { an: false });
  expect((await hole()).status).toBe(200);
});
