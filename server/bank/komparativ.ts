// Komparativ y Superlativ (Lektion 9 «Auf die Plätze!»): preguntas escritas a mano y otras generadas a partir de una
// tabla de adjetivos con sus formas y una frase de ejemplo para cada uno. La correcta va siempre la primera (se barajan).
// Antes vivían solo en el Deutsch Deck (games/deck/extra-questions.mjs); aquí las usan todos los juegos.
import type { Difficulty, QMc } from '../../shared/types.ts';
import { mc, type Meta } from './h.ts';

const m = (d: Difficulty, x: string, why?: string): Meta => ({ t: 'adjektiv', d, s: 'trainer', x, ...(why || d === 'hard' ? { why: why ?? x } : {}), tags: ['komparativ'] });

/** Escritas a mano. */
const HAND: [Difficulty, string, string[], string][] = [
  ['easy', 'Mia ist ___ als Jonas. (schnell)', ['schneller', 'schnell', 'am schnellsten'], 'Komparativ: adjetivo + -er + als → schneller als.'],
  ['easy', 'Berlin ist größer ___ Hamburg.', ['als', 'wie', 'dann'], 'Para comparar cosas distintas: -er + als. Nunca «größer wie».'],
  ['easy', 'Tom ist so groß ___ Nora.', ['wie', 'als', 'so'], 'Igual de…: so + adjetivo + wie.'],
  ['easy', 'Lisa läuft am ___. (schnell)', ['schnellsten', 'schneller', 'schnell'], 'Superlativ: am + adjetivo + -sten → am schnellsten.'],
  ['easy', 'Ich trinke ___ Tee als Kaffee. (gern)', ['lieber', 'gerner', 'mehr gern'], 'Irregular: gern → lieber → am liebsten.'],
  ['easy', 'Das Wasser ist so kalt ___ Eis!', ['wie', 'als', 'dass'], 'so + adjetivo + wie: tan … como.'],
  ['medium', 'Ben ist nicht so schnell ___ Mia.', ['wie', 'als', 'so'], 'nicht so … wie = menos … que.'],
  ['medium', '¿Qué frase es correcta?', ['Mein Handy ist neuer als deins.', 'Mein Handy ist neuer wie deins.', 'Mein Handy ist mehr neu als deins.'], 'Komparativ = -er + als: neuer als. Nunca «mehr neu» ni «wie».'],
  ['medium', 'Von allen Getränken trinke ich am ___ Wasser. (gern)', ['liebsten', 'gernsten', 'meisten'], 'gern → lieber → am liebsten.'],
  ['medium', 'Paul hat ___ Geld als Lisa. (viel)', ['mehr', 'vieler', 'meister'], 'viel → mehr, y mehr no cambia nunca: mehr Geld.'],
  ['hard', '¿Qué frase es correcta?', ['Anna ist älter als ihr Bruder.', 'Anna ist älter wie ihr Bruder.', 'Anna ist mehr alt als ihr Bruder.', 'Anna ist alter als ihr Bruder.'], 'alt → älter (Umlaut) + als.'],
  ['hard', '¿Qué frase es correcta?', ['Heute ist es genauso kalt wie gestern.', 'Heute ist es genauso kälter wie gestern.', 'Heute ist es genauso kalt als gestern.'], 'Igualdad: (genau)so + adjetivo sin cambiar + wie.'],
  ['hard', '¿Qué frase es correcta?', ['Im Juli ist es am wärmsten.', 'Im Juli ist es am wärmste.', 'Im Juli ist es am warmsten.', 'Im Juli ist es das wärmsten.'], 'Superlativ con am: am + wärm + -sten.'],
  ['hard', '¿Qué frase es correcta?', ['Ich esse lieber Pizza als Pasta.', 'Ich esse gerner Pizza als Pasta.', 'Ich esse mehr gern Pizza als Pasta.', 'Ich esse lieber Pizza wie Pasta.'], 'gern → lieber + als.'],
  ['hard', '¿Qué frase es correcta?', ['Mein Opa ist nicht so alt wie meine Oma.', 'Mein Opa ist nicht so älter wie meine Oma.', 'Mein Opa ist nicht so alt als meine Oma.'], 'nicht so + adjetivo sin cambiar + wie.'],
  ['hard', 'Wer hat ___ Bücher, du oder dein Bruder? (viel)', ['mehr', 'vielere', 'am meisten', 'meister'], 'viel → mehr, invariable: mehr Bücher.'],
];

/** Adjetivo, Komparativ, Superlativ (sin «am»), traducción, frase con Komparativ y frase con Superlativ. */
const ADJ: [string, string, string, string, string, string][] = [
  ['schnell', 'schneller', 'schnellsten', 'rápido', 'Ein Auto ist ___ als ein Fahrrad.', 'Der Gepard läuft am ___.'],
  ['langsam', 'langsamer', 'langsamsten', 'lento', 'Eine Schnecke ist ___ als ein Hund.', 'Die Schildkröte läuft am ___.'],
  ['groß', 'größer', 'größten', 'grande', 'Ein Elefant ist ___ als eine Maus.', 'Der Blauwal ist am ___.'],
  ['klein', 'kleiner', 'kleinsten', 'pequeño', 'Eine Maus ist ___ als eine Katze.', 'Das Baby ist am ___.'],
  ['alt', 'älter', 'ältesten', 'viejo, mayor', 'Mein Opa ist ___ als mein Vater.', 'Meine Uroma ist am ___.'],
  ['jung', 'jünger', 'jüngsten', 'joven', 'Meine Schwester ist ___ als ich.', 'Das Baby ist am ___.'],
  ['lang', 'länger', 'längsten', 'largo', 'Der Rhein ist ___ als die Spree.', 'Im Juni sind die Tage am ___.'],
  ['kurz', 'kürzer', 'kürzesten', 'corto', 'Im Winter sind die Tage ___ als im Sommer.', 'Im Dezember sind die Tage am ___.'],
  ['warm', 'wärmer', 'wärmsten', 'cálido', 'Im Mai ist es ___ als im März.', 'Im August ist es am ___.'],
  ['kalt', 'kälter', 'kältesten', 'frío', 'Im Januar ist es ___ als im Oktober.', 'Im Januar ist es am ___.'],
  ['teuer', 'teurer', 'teuersten', 'caro', 'Ein Auto ist ___ als ein Fahrrad.', 'Das Hotel am Strand ist am ___.'],
  ['billig', 'billiger', 'billigsten', 'barato', 'Das Brot ist ___ als der Kuchen.', 'Im Supermarkt ist das Obst am ___.'],
  ['gut', 'besser', 'besten', 'bueno, bien', 'Lena spricht ___ Deutsch als Tim.', 'Lena spricht am ___ Deutsch.'],
  ['viel', 'mehr', 'meisten', 'mucho', 'Tim isst ___ Brot als ich.', 'Mein Bruder isst am ___.'],
  ['gern', 'lieber', 'liebsten', 'con gusto (preferir)', 'Ich spiele ___ Fußball als Tennis.', 'Ich spiele am ___ Fußball.'],
  ['hoch', 'höher', 'höchsten', 'alto', 'Die Zugspitze ist ___ als der Brocken.', 'Der Mount Everest ist am ___.'],
  ['nah', 'näher', 'nächsten', 'cerca', 'Der Bäcker ist ___ als der Supermarkt.', 'Die Haltestelle ist am ___.'],
  ['schön', 'schöner', 'schönsten', 'bonito', 'Der Park ist ___ als die Straße.', 'Im Frühling ist der Garten am ___.'],
  ['laut', 'lauter', 'lautesten', 'alto (volumen), ruidoso', 'Ein Konzert ist ___ als eine Bibliothek.', 'Mein kleiner Bruder schreit am ___.'],
  ['leise', 'leiser', 'leisesten', 'bajo (volumen), silencioso', 'Eine Katze ist ___ als ein Hund.', 'In der Bibliothek ist es am ___.'],
  ['schwer', 'schwerer', 'schwersten', 'pesado, difícil', 'Ein Koffer ist ___ als eine Tasche.', 'Die Prüfung im Juni war am ___.'],
  ['leicht', 'leichter', 'leichtesten', 'ligero, fácil', 'Eine Feder ist ___ als ein Stein.', 'Die erste Übung ist am ___.'],
  ['stark', 'stärker', 'stärksten', 'fuerte', 'Ein Löwe ist ___ als eine Katze.', 'Mein Vater ist am ___.'],
  ['heiß', 'heißer', 'heißesten', 'caluroso, caliente', 'In Sevilla ist es ___ als in Hamburg.', 'Im Juli ist es am ___.'],
  ['süß', 'süßer', 'süßesten', 'dulce', 'Schokolade ist ___ als Brot.', 'Der Kuchen von Oma ist am ___.'],
  ['neu', 'neuer', 'neuesten', 'nuevo', 'Mein Handy ist ___ als deins.', 'Das Handy von Lisa ist am ___.'],
  ['interessant', 'interessanter', 'interessantesten', 'interesante', 'Das Buch ist ___ als der Film.', 'Geschichte finde ich am ___.'],
  ['dunkel', 'dunkler', 'dunkelsten', 'oscuro', 'Im Winter ist es ___ als im Sommer.', 'Um Mitternacht ist es am ___.'],
];
const IRREG = new Set(['gut', 'viel', 'gern', 'hoch', 'nah']);

function generated(): QMc[] {
  const out: QMc[] = [];
  for (const [adj, komp, sup, es, sKomp, sSup] of ADJ) {
    const irr = IRREG.has(adj), plain = komp.replace(/[äöü]/g, (c) => ({ ä: 'a', ö: 'o', ü: 'u' })[c] ?? c);
    // ¿Gana Umlaut al comparar? (schön y süß ya lo llevan en la base: ahí no hay error de Umlaut posible)
    const um = (/[äöü]/.test(komp) && !/[äöü]/.test(adj)) || irr;
    // Errores típicos: sin Umlaut, con «mehr», con -esten/-sten cambiados, el superlativo en lugar del comparativo
    const kompWrong = [...new Set([irr ? `${adj}er` : um ? plain : `mehr ${adj}`, `mehr ${adj}`, `am ${sup}`])].filter((w) => w !== komp);
    // -sten / -esten cambiados (salvo los irregulares y «neu», que admite neuesten y neusten)
    const swap = adj === 'neu' ? 'neueste' : irr ? `${adj}sten` : sup.endsWith('esten') ? `${sup.slice(0, -5)}sten` : `${sup.slice(0, -4)}esten`;
    const supWrong = [...new Set([swap, um && !irr ? sup.replace(/[äöü]/, (c) => ({ ä: 'a', ö: 'o', ü: 'u' })[c] ?? c) : adj === 'neu' ? 'neuen' : `${adj}sten`, komp])].filter((w) => w !== sup);
    const why = irr ? `«${adj}» es irregular: ${adj} → ${komp} → am ${sup}.` : um ? `«${adj}» lleva Umlaut: ${komp} → am ${sup}.` : `${adj} → ${komp} → am ${sup}.`;
    const tail = /[tdszß]$/.test(adj.replace(/e$/, '')) && sup.endsWith('esten') ? ' Si el adjetivo acaba en -t, -d, -s, -ß o -z, el superlativo lleva -esten.' : '';
    out.push(mc(m(irr ? 'medium' : 'easy', `${why} (${es})`), `${adj} → ___`, [komp, ...kompWrong.slice(0, 2)]));
    out.push(mc(m(irr || um ? 'medium' : 'easy', `${why}${tail}`), `${adj} → am ___`, [sup, ...supWrong.slice(0, 2)]));
    out.push(mc(m(irr ? 'medium' : 'easy', `${why} Para comparar: Komparativ + als.`), `${sKomp} (${adj})`, [komp, adj, `am ${sup}`, ...(um && !irr ? [plain] : [])]));
    out.push(mc(m(irr || um ? 'medium' : 'easy', `${why} Superlativ: am + …sten.`), `${sSup} (${adj})`, [sup, komp, ...(swap !== sup ? [swap] : [])]));
  }
  return out;
}

export function komparativQuestions(): QMc[] {
  return [...HAND.map(([d, p, o, x]) => mc(m(d, x), p, o)), ...generated()];
}
