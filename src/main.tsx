import './stil.css';
import { createRoot } from 'react-dom/client';
import { Start } from './Start';
import { Host } from './Host';
import { Handy } from './Handy';
import { fliege } from './flug';
import { korn } from './malen';
import { OHNE_SERVER, istHost, raum } from './weg';

korn();
fliege();

const seite = istHost ? <Host /> : raum?.length === 4 ? <Handy code={raum} /> : <Start falsch={raum} />;
// Auf der Webseite wechselt nur der Teil hinter dem #, das allein lädt keine neue Seite
if (OHNE_SERVER) addEventListener('hashchange', () => location.reload());

// Die Leinwand misst Schrift aus, dafür muss sie geladen sein
void Promise.race([document.fonts.load('700 40px "Barlow Condensed"', 'AÖß'), new Promise((ok) => setTimeout(ok, 1500))])
  .catch(() => {})
  .then(() => createRoot(document.getElementById('root')!).render(seite));
