import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Anonyme Besucherzahlen, nur auf der Webseite */
const zaehler: Plugin = {
  name: 'zaehler',
  transformIndexHtml: () => [{ tag: 'script', attrs: { 'data-goatcounter': 'https://streaker3.goatcounter.com/count', async: true, src: '//gc.zgo.at/count.js' }, injectTo: 'body' }],
};

// `--mode web` baut die Webseite: Der große Bildschirm führt das Spiel, der Spiele-Server reicht die Nachrichten weiter
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'web' ? [zaehler] : [])],
  ...(mode === 'web' && {
    base: './',
    resolve: { alias: { 'socket.io-client': fileURLToPath(new URL('src/web/leitung.ts', import.meta.url)) } },
  }),
  build: { target: 'es2020', ...(mode === 'web' && { outDir: 'dist-web' }) },
}));
