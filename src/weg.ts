/** Adressen der drei Seiten. Zu Hause liefert der eigene Server jeden Pfad aus.
 *  Auf der Webseite (npm run build:web) führt der große Bildschirm das Spiel. Es gibt nur eine Datei, dort steht der Raum hinter dem #. */
export const OHNE_SERVER = import.meta.env.MODE === 'web';

// Die Tests laufen ohne Browser
const hier = typeof location === 'undefined' ? new URL('http://localhost/') : location;
const gewuenscht = OHNE_SERVER ? hier.hash.slice(1) : (/^\/r\/([a-z]*)\/?$/i.exec(hier.pathname)?.[1] ?? '');
export const istHost = OHNE_SERVER ? gewuenscht === 'host' : /^\/host\/?$/.test(hier.pathname);
/** Was als Raumcode in der Adresse steht, auch wenn es keiner ist */
export const raum = istHost ? undefined : gewuenscht.replace(/[^a-z]/gi, '').toUpperCase() || undefined;

export const START = OHNE_SERVER ? './' : '/';
export const HOST = OHNE_SERVER ? '#host' : '/host';
export const raumPfad = (code: string) => (OHNE_SERVER ? `#${code}` : `/r/${code}`);
/** Hier hängt `raumPfad` dran, damit die Handys den Raum finden */
export const BASIS = OHNE_SERVER ? hier.origin + hier.pathname : hier.origin;
