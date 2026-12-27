/** Ordnet die vielen Genres von iTunes den fünf Richtungen der Lobby zu. */
import type { Richtung } from '../shared/typen';

const MUSTER: [RegExp, Richtung][] = [
  [/schlager|volksmusik/i, 'schlager'],
  [/hip.?hop|\brap\b|r&b|soul|funk/i, 'hiphop'],
  [/dance|electro|elektro|house|techno|trance|disco|garage/i, 'dance'],
  [/rock|metal|punk|alternative|new wave|grunge|\bindie/i, 'rock'],
  [/pop|songwriter|country|folk|reggae|latin/i, 'pop'],
];

/** Hier liegt iTunes daneben */
const VON_HAND: Record<string, Richtung> = {
  'The Sugarhill Gang': 'hiphop', 'Udo Jürgens': 'schlager', 'Dschinghis Khan': 'schlager', 'DJ Ötzi': 'schlager', 'Donna Summer': 'dance', 'Bee Gees': 'dance', 'Peter Fox': 'hiphop',
  'Ich + Ich': 'pop', 'Kraftwerk': 'dance', 'Daft Punk': 'dance', 'Scooter': 'dance', 'Michael Jackson': 'pop', 'David Bowie': 'rock', 'Elvis Presley': 'rock', 'The Beatles': 'rock',
};

const roh = (genre: string | undefined): Richtung | null => MUSTER.find(([m]) => m.test((genre ?? '').replace(/^Weihnachten:.*|Soundtracks?/i, '')))?.[1] ?? null;

/** Sagt das Genre nichts aus (Soundtrack, Jazz, Weihnachten), entscheiden die übrigen Songs desselben Interpreten. */
export function richtungen(songs: { interpret: string; genre?: string }[]): Richtung[] {
  const haeufig = (interpret: string): Richtung | null => {
    const zahl = new Map<Richtung, number>();
    for (const s of songs) {
      const r = s.interpret === interpret ? roh(s.genre) : null;
      if (r) zahl.set(r, (zahl.get(r) ?? 0) + 1);
    }
    return [...zahl].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  return songs.map((s) => VON_HAND[s.interpret] ?? roh(s.genre) ?? haeufig(s.interpret) ?? 'pop');
}
