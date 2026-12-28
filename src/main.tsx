import './stil.css';
import { createRoot } from 'react-dom/client';
import { Start } from './Start';
import { Host } from './Host';
import { Handy } from './Handy';
import { korn } from './malen';
import { OHNE_SERVER, beiWechsel, istHost, raum } from './weg';

korn();

const seite = () => (istHost ? <Host /> : raum?.length === 4 ? <Handy code={raum} /> : <Start falsch={raum} />);
// Auf der Webseite wechselt nur der Teil hinter dem #, das allein lädt keine neue Seite
if (OHNE_SERVER) addEventListener('hashchange', () => location.reload());
// Zurück-Taste nach dem Flug von der Startseite
addEventListener('popstate', () => location.reload());

// Die Leinwand misst Schrift aus, dafür muss sie geladen sein
void Promise.race([document.fonts.load('700 40px "Barlow Condensed"', 'AÖß'), new Promise((ok) => setTimeout(ok, 1500))])
  .catch(() => {})
  .then(() => {
    const wurzel = createRoot(document.getElementById('root')!), zeige = () => wurzel.render(seite());
    beiWechsel(zeige);
    zeige();
  });
