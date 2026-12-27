import fs from 'node:fs';

export interface ListenSong {
  id: string;
  titel: string;
  titelAuch: string[];
  interpret: string;
  interpretAuch: string[];
  jahr: number;
  deutsch: boolean;
}

const slug = (s: string) =>
  s.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function leseListe(): ListenSong[] {
  const text = fs.readFileSync(new URL('./liste.txt', import.meta.url), 'utf8');
  return text
    .split('\n')
    .filter((z) => z.trim() && !z.startsWith('#'))
    .map((z) => {
      const [jahr, titelRoh, interpretRoh, art] = z.split('|');
      const [titel, ...titelAuch] = titelRoh!.split('~');
      const [haupt, ...interpretAuch] = interpretRoh!.split('~');
      const nachname = haupt!.includes('*') ? haupt!.split('*')[1]!.split(' & ')[0]! : null;
      const interpret = haupt!.replace('*', '');
      return {
        id: slug(`${interpret} ${titel}`),
        titel: titel!,
        titelAuch,
        interpret,
        interpretAuch: nachname ? [nachname, ...interpretAuch] : interpretAuch,
        jahr: Number(jahr),
        deutsch: art?.trim() === 'd',
      };
    });
}
