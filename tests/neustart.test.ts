import { expect, it } from 'vitest';
import { geraet, server } from './hilfe';

it('zwei Räume überleben einen Neustart des Servers', { timeout: 20_000 }, async () => {
  const p = await server(4391);
  const raeume = [];
  for (let i = 0; i < 2; i++) {
    const h = geraet();
    const r = await h.ruf('host:neu');
    const a = await geraet().ruf('spieler:beitreten', { code: r.code, name: 'Anna' });
    await geraet().ruf('spieler:beitreten', { code: r.code, name: 'Ben' });
    if (!i) {
      expect((await h.ruf('host:start')).ok).toBe(true);
      await h.ruf('host:pause', { an: true });
    }
    raeume.push({ code: r.code, token: r.token, spieler: a.token, phase: i ? 'LOBBY' : 'HOEREN' });
  }
  const ende = new Promise((ok) => { p.removeAllListeners('exit'); p.on('exit', ok); });
  p.kill('SIGTERM');
  await ende;
  await server(4391);
  for (const r of raeume) {
    const h = geraet();
    expect(await h.ruf('host:zurueck', { code: r.code, token: r.token })).toMatchObject({ ok: true });
    expect(await geraet().ruf('spieler:zurueck', { code: r.code, token: r.spieler })).toMatchObject({ ok: true });
    await expect.poll(() => h.stand?.phase).toBe(r.phase);
    if (r.phase === 'HOEREN') expect(h.stand!.pause).toBe('hand');
    expect(h.stand!.spieler.map((s) => s.name)).toEqual(['Anna', 'Ben']);
  }
});
