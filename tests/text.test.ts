import { describe, expect, it } from 'vitest';
import { normalisiere, passt, passtInterpret, varianten } from '../shared/text';
import { leseListe } from '../songs/liste';

const ja: [string, string, string[]?][] = [
  ['bohemian rapsody', 'Bohemian Rhapsody'],
  ['beatles', 'The Beatles'],
  ['satisfaction', "(I Can't Get No) Satisfaction", ['Satisfaction']],
  ['sweet dreams', 'Sweet Dreams (Are Made of This)'],
  ['Gronemeyer', 'Herbert Grönemeyer', ['Grönemeyer']],
  ['herbert groenemeyer', 'Herbert Grönemeyer'],
  ['ac dc', 'AC/DC'],
  ['guns and roses', "Guns N' Roses"],
  ['simon und garfunkel', 'Simon & Garfunkel'],
  ['pink', 'P!nk'],
  ['beyonce', 'Beyoncé'],
  ['sinead oconnor', "Sinéad O'Connor"],
  ['ymca', 'Y.M.C.A.'],
  ['99 luftballon', '99 Luftballons'],
  ['kesha', 'Kesha'],
  ...['queeen', 'quen', 'qeen', 'qeuen'].map((e): [string, string] => [e, 'Queen']),
  ['rhianna', 'Rihanna'], ['beatels', 'The Beatles'], ['shakria', 'Shakira'], ['aviici', 'Avicii'], ['umberlla', 'Umbrella'], ['take me on', 'Take On Me'],
  ['girls just wanna have fun', 'Girls Just Want to Have Fun'], ['welcome the black parade', 'Welcome to the Black Parade'],
  ['i want to dance with somebody', 'I Wanna Dance with Somebody'], ['you are my heart', "You're My Heart"], ['nothing compars to you', 'Nothing Compares 2 U'],
];
const nein: [string, string][] = [['', 'Queen'], ['abc', 'ABBA'], ['bad', 'Bed'], ['yesterday', 'Imagine'], ['1978', '1979'], ['the', 'The Who'], ['one', 'U2'], ['help', 'Hello']];

describe('Texteingabe', () => {
  it.each(ja)('„%s“ gilt für „%s“', (e, l, auch) => expect(passt(e, l, auch)).toBe(true));
  it.each(nein)('„%s“ gilt nicht für „%s“', (e, l) => expect(passt(e, l)).toBe(false));
});

describe('Songliste', () => {
  const liste = leseListe();
  it('über 300 eindeutige Songs mit gültigen Jahren', () => {
    expect(liste.length).toBeGreaterThan(300);
    expect(new Set(liste.map((s) => s.id)).size).toBe(liste.length);
    for (const s of liste) expect(s.jahr, s.id).toSatisfy((j: number) => j >= 1950 && j <= 2026);
  });
  it('jede Lösung passt auf sich selbst', () => {
    for (const s of liste) {
      expect(passt(s.titel, s.titel, s.titelAuch), s.id).toBe(true);
      expect(passt(s.interpret, s.interpret, s.interpretAuch), s.id).toBe(true);
    }
  });
});

describe('Gegen die echte Liste', () => {
  const liste = leseListe();
  const titel = new Set(liste.flatMap((s) => varianten(s.titel, s.titelAuch).map(normalisiere)));
  const wer = new Set(liste.flatMap((s) => varianten(s.interpret, s.interpretAuch).map(normalisiere)));
  const T = (e: string, song: string) => { const s = liste.find((x) => x.titel.startsWith(song))!; return passt(e, s.titel, s.titelAuch, titel); };
  const I = (e: string, song: string) => { const s = liste.find((x) => x.titel.startsWith(song))!; return passtInterpret(e, s.interpret, s.interpretAuch, wer); };
  it.each([
    ['Mambo Number 5', 'Mambo No. 5'], ['mambo nummer fünf', 'Mambo No. 5'], ['nothing compares to you', 'Nothing Compares'], ['Mister Brightside', 'Mr. Brightside'],
    ['neunundneunzig luftballons', '99 Luft'], ['zehn kleine jägermeister', 'Zehn kleine'], ['10 kleine Jägermeister', 'Zehn kleine'], ['seven nation army', 'Seven Nation'],
    ['7 nation army', 'Seven Nation'], ['song two', 'Song 2'], ['hit me baby one more time', '...Baby'], ['take me home', 'Take Me Home'], ['tick tock', 'TiK ToK'], ['wonderful world', 'What a Wonderful'], ['get lucky feat pharrell', 'Get Lucky'],
  ])('Titel „%s“ gilt für „%s…“', (e, s) => expect(T(e, s)).toBe(true));
  it.each([['song 3', 'Song 2'], ['98 luftballons', '99 Luft'], ['90 millionen', '80 Mill'], ['believer', 'Believe'], ['lets twist again', 'The Twist']])(
    'Titel „%s“ gilt nicht für „%s…“', (e, s) => expect(T(e, s)).toBe(false));
  it.each([
    ['Luis Fonsi feat. Daddy Yankee', 'Despacito'], ['Eminem feat Rihanna', 'Love the Way'], ['bradley cooper und lady gaga', 'Shallow'], ['Bruno Mars & Rose', 'APT.'], ['gaga', 'Poker Face'],
    ['die fantastischen 4', 'MfG'], ['fanta vier', 'MfG'], ['fifty cent', 'In da Club'], ['four non blondes', "What's Up"], ['aha', 'Take On Me'], ['chili peppers', 'Californication'], ['toten hosen', 'Tage wie diese'], ['hosen', 'Tage wie diese'], ['Simon and Garfunkel', 'Mrs. Robinson'], ['earth wind and fire', 'September'],
  ])('Interpret „%s“ gilt für „%s…“', (e, s) => expect(I(e, s)).toBe(true));
  it.each([['Nena', 'Satellite'], ['Lena', '99 Luft'], ['Dido', 'Astronaut'], ['Cash', 'London Calling'], ['Clash', 'Ring of Fire'], ['Perry', 'Johnny B'], ['Summer', 'Der letzte Song'], ['Lady Gaga und Cher', 'Shallow']])(
    'Interpret „%s“ gilt nicht für „%s…“', (e, s) => expect(I(e, s)).toBe(false));
});
