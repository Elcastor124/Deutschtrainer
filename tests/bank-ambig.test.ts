// Preguntas con dos respuestas buenas («Sie ___ am Montag. (kaufen)» → kauft y kaufen): detección y corrección.
import { describe, expect, it } from 'vitest';
import { twoWays, third } from '../server/bank/ambig.ts';
import { loadBank } from '../server/bank/index.ts';
import { grade, makeInstance } from '../server/grade.ts';
import type { QGap, QMc, QWrite } from '../shared/types.ts';

const base = { id: 't', topic: 'praesens', diff: 'easy', src: 'bank', explain: '' } as const;
const mc = (prompt: string, options: string[], answer = 0): QMc => ({ ...base, type: 'mc', prompt, options, answer });

describe('tercera persona', () => {
  it.each([
    ['kaufen', 'kauft'], ['arbeiten', 'arbeitet'], ['finden', 'findet'], ['öffnen', 'öffnet'], ['kommen', 'kommt'], ['lernen', 'lernt'], ['tanzen', 'tanzt'],
    ['heißen', 'heißt'], ['wandern', 'wandert'], ['sein', 'ist'], ['haben', 'hat'], ['können', 'kann'], ['lesen', 'liest'], ['fahren', 'fährt'], ['möchten', 'möchte'],
  ])('%s → %s', (inf, sg) => { expect(third(inf).sg).toBe(sg); });
  it('el plural es el infinitivo, salvo sein', () => { expect(third('kaufen').pl).toBe('kaufen'); expect(third('sein').pl).toBe('sind'); });
});

describe('dos respuestas buenas', () => {
  it('«Sie ___» a principio de frase admite ella y ellos/usted', () => {
    const q = twoWays(mc('Sie ___ am Montag. (kaufen)', ['kaufen', 'kauft', 'kaufst']));
    expect(q.also).toEqual([1]);
    const q2 = twoWays(mc('Sie ___ am Montag. (kaufen)', ['kaufst', 'kauft', 'kaufen'], 1));
    expect(q2.also).toEqual([2]);
  });
  it('«sie» en minúscula junto al hueco también (ella o ellos)', () => {
    expect(twoWays(mc('Am Montag ___ sie Brot. (kaufen)', ['kauft', 'kaufen', 'kaufst'])).also).toEqual([1]);
    expect(twoWays(mc('Heute sie ___ müde.', ['ist', 'sind', 'bist'])).also).toEqual([1]);
  });
  it('sin pista entre paréntesis lo deduce de las opciones (sein, haben, modales)', () => {
    expect(twoWays(mc('Sie ___ gestern ins Kino gegangen.', ['ist', 'sind', 'bist'])).also).toEqual([1]);
    expect(twoWays(mc('Sie ___ heute nicht kommen.', ['kann', 'können', 'kannst'])).also).toEqual([1]);
  });
  it('no toca los casos que no son ambiguos', () => {
    // «Sie» con mayúscula en medio de la frase es usted: solo plural
    expect(twoWays(mc('Woher ___ Sie? (kommen)', ['kommen', 'kommt', 'kommst'])).also).toBeUndefined();
    // el verbo de antes ya dice que es ella
    expect(twoWays(mc('Sie lernt nicht, obwohl sie morgen eine Prüfung ___. (haben)', ['hat', 'haben', 'hast'])).also).toBeUndefined();
    // otros sujetos
    expect(twoWays(mc('Er ___ am Montag. (kaufen)', ['kauft', 'kaufen', 'kaufst'])).also).toBeUndefined();
    // la otra forma no está entre las opciones
    expect(twoWays(mc('Sie ___ am Montag. (kaufen)', ['kaufen', 'kaufst', 'kaufe'])).also).toBeUndefined();
  });
  it('en huecos y respuestas escritas se acepta la otra forma al escribirla', () => {
    const g: QGap = { ...base, type: 'gap', prompt: 'Perfekt', text: 'Sie ___ im Supermarkt ___.', gaps: [['hat'], ['eingekauft']] };
    expect(twoWays(g).gaps).toEqual([['hat', 'haben'], ['eingekauft']]);
    const w: QWrite = { ...base, type: 'write', prompt: 'Sie ___ am Montag. (kaufen)', accept: ['kaufen'] };
    expect(twoWays(w).accept).toEqual(['kaufen', 'kauft']);
  });
  it('la corrección da por buena cualquiera de las dos', () => {
    const q = twoWays(mc('Sie ___ am Montag. (kaufen)', ['kaufen', 'kauft', 'kaufst']));
    const inst = makeInstance(q, () => 0);
    const pick = (text: string) => inst.opt!.findIndex((orig) => q.options[orig] === text);
    expect(grade(q, inst, { choice: pick('kauft') }, true).status).toBe('correct');
    expect(grade(q, inst, { choice: pick('kaufen') }, true).status).toBe('correct');
    expect(grade(q, inst, { choice: pick('kaufst') }, true).status).toBe('wrong');
  });
  it('en el banco real: las de «Sie ___» aceptan las dos y nada más cambia', () => {
    const bank = [...loadBank().values()];
    const two = bank.filter((q): q is QMc => q.type === 'mc' && !!q.also);
    expect(two.length).toBeGreaterThan(50);
    for (const q of two) {
      expect(q.prompt).toMatch(/(^|[.!?]\s+)Sie\s+___|\bsie\s+___|___\s+sie\b/);
      for (const i of q.also!) expect(i).not.toBe(q.answer);
    }
    const kann = two.find((q) => q.prompt.startsWith('Sie ___ heute nicht kommen.'))!;
    expect([kann.options[kann.answer], ...kann.also!.map((i) => kann.options[i])].sort()).toEqual(['kann', 'können']);
  });
});
