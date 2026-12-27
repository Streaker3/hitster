import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io, type Socket } from 'socket.io-client';
import { afterEach } from 'vitest';
import type { Stand } from '../shared/typen';

/** Echter Serverprozess und echte Verbindungen. Jede Testdatei nimmt ihren eigenen Port. */
let PORT = 0;
export const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'hipster-'));
export const offen: (() => unknown)[] = [];
afterEach(async () => { await Promise.all(offen.splice(0).map((f) => f())); });

export async function server(port: number, env = {}): Promise<ChildProcess> {
  PORT = port;
  const p = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, PORT: String(PORT), SICHERUNG: path.join(ordner, 'raeume.json'), ...env } });
  // Erst wenn der Prozess wirklich weg ist, ist der Port für den nächsten Test frei
  const weg = new Promise((ok) => p.on('close', ok));
  offen.push(() => { p.kill('SIGKILL'); return weg; });
  await new Promise<void>((ok, nein) => {
    p.stdout!.on('data', (d) => String(d).includes('Hipster läuft') && ok());
    p.on('exit', (c) => nein(new Error(`Server beendet: ${c}`)));
  });
  return p;
}
export function geraet() {
  const s: Socket = io(`http://localhost:${PORT}`, { transports: ['websocket'], reconnection: false });
  offen.push(() => s.close());
  const g = { stand: null as Stand | null, ersetzt: false, zu: () => s.close(), ruf: (n: string, d = {}) => s.timeout(4000).emitWithAck(n, d) };
  s.on('stand', (x: Stand) => { g.stand = x; });
  s.on('ersetzt', () => { g.ersetzt = true; });
  return g;
}

