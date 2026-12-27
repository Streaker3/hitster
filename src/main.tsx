import './stil.css';
import { createRoot } from 'react-dom/client';
import { Start } from './Start';
import { Host } from './Host';
import { Handy } from './Handy';

const pfad = location.pathname;
const raum = /^\/r\/([a-z]*)\/?$/i.exec(pfad)?.[1]?.toUpperCase();
const seite = raum?.length === 4 ? <Handy code={raum} /> : /^\/host\/?$/.test(pfad) ? <Host /> : <Start falsch={raum} />;

// Die Leinwand misst Schrift aus, dafür muss sie geladen sein
void Promise.race([document.fonts.load('700 40px "Barlow Condensed"', 'AÖß'), new Promise((ok) => setTimeout(ok, 1500))])
  .catch(() => {})
  .then(() => createRoot(document.getElementById('root')!).render(seite));
