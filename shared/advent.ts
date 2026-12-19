// Adventskalender (catálogo compartido servidor/cliente): 24 puertas, cada una con una palabra alemana de Navidad
// y, algunos días, un premio. El servidor decide qué se puede abrir y entrega los premios (server/advent.ts).
import { XMAS_ENABLED } from './season-config.ts';
export type AdventReward =
  | { kind: 'word' }
  /** Una caja de skin de Klaus (lootbox). `gold`: caja dorada, con más probabilidad de Klaus épicos y legendarios (las míticas solo salen en la Caja aleatoria de la tienda). */
  | { kind: 'box'; gold?: true }
  /** Días de Plus para la propia cuenta. */
  | { kind: 'plus'; days: number }
  /** Enlace-regalo: una semana de Plus para UN amigo nuevo. */
  | { kind: 'gift' }
  /** Skin exclusiva del calendario (no sale en las cajas). */
  | { kind: 'skin'; skin: string };

export interface AdventDay { de: string; es: string; note: string; reward: AdventReward }

export const ADVENT_GIFT_DAYS = 7;
/** Solo cuentas recién creadas pueden recibir el regalo (igual que las invitaciones). */
export const ADVENT_GIFT_WINDOW_MS = 48 * 3_600_000;
export const ADVENT_GIFT_IP_PER_DAY = 3;

const box: AdventReward = { kind: 'box' }, word: AdventReward = { kind: 'word' }, plus1: AdventReward = { kind: 'plus', days: 1 };
const goldBox: AdventReward = { kind: 'box', gold: true };
export const ADVENT: readonly AdventDay[] = [
  { de: 'der Advent', es: 'el Adviento', note: 'Las cuatro semanas antes de Navidad. Cada domingo se enciende una vela.', reward: box },
  { de: 'der Adventskalender', es: 'el calendario de Adviento', note: '24 puertas: «Türchen» es la puertecita de cada día.', reward: goldBox },
  { de: 'die Kerze', es: 'la vela', note: 'Plural: die Kerzen. «Eine Kerze anzünden» = encender una vela.', reward: plus1 },
  { de: 'der Schnee', es: 'la nieve', note: '«Es schneit!» = ¡Está nevando!', reward: box },
  { de: 'der Weihnachtsmarkt', es: 'el mercado de Navidad', note: 'Casetas de madera, luces y algo caliente entre las manos.', reward: goldBox },
  { de: 'der Nikolaus', es: 'San Nicolás', note: 'El 6 de diciembre deja dulces en las botas limpias. Hoy regalas tú.', reward: { kind: 'gift' } },
  { de: 'der Glühwein', es: 'el vino caliente especiado', note: 'Para niños existe el «Kinderpunsch», sin alcohol.', reward: goldBox },
  { de: 'die Plätzchen', es: 'las galletas de Navidad', note: '«Plätzchen backen» = hornear galletas. ¡Tradición de diciembre!', reward: box },
  { de: 'der Tannenbaum', es: 'el abeto / árbol de Navidad', note: 'También «der Weihnachtsbaum». Y sí: «O Tannenbaum».', reward: goldBox },
  { de: 'der Lebkuchen', es: 'el pan de jengibre', note: 'Los más famosos vienen de Núremberg. Hoy Klaus se pone travieso: skin Krampus.', reward: { kind: 'skin', skin: 'krampus' } },
  { de: 'das Geschenk', es: 'el regalo', note: 'Plural: die Geschenke. «schenken» = regalar.', reward: plus1 },
  { de: 'der Stern', es: 'la estrella', note: 'Plural: die Sterne. En alemán la estrella es masculina.', reward: word },
  { de: 'die Lichterkette', es: 'la guirnalda de luces', note: 'Licht (luz) + Kette (cadena).', reward: box },
  { de: 'der Schneemann', es: 'el muñeco de nieve', note: '«Einen Schneemann bauen» = hacer un muñeco de nieve. Klaus se abriga: skin Winterschal.', reward: { kind: 'skin', skin: 'winterschal' } },
  { de: 'der Schlitten', es: 'el trineo', note: '«Schlitten fahren» = ir en trineo.', reward: word },
  { de: 'die Mütze', es: 'el gorro', note: 'El de Klaus es una «Weihnachtsmütze».', reward: word },
  { de: 'das Rentier', es: 'el reno', note: 'Plural: die Rentiere. Hoy a Klaus le salen alas: skin Engel.', reward: { kind: 'skin', skin: 'engel' } },
  { de: 'der Stollen', es: 'el Stollen (pan dulce con frutas)', note: 'Típico de Dresde, cubierto de azúcar glas.', reward: word },
  { de: 'die Glocke', es: 'la campana', note: '«Die Glocken läuten» = suenan las campanas.', reward: box },
  { de: 'gemütlich', es: 'acogedor, a gusto', note: 'La palabra alemana del invierno: manta, té y calma.', reward: word },
  { de: 'die Familie', es: 'la familia', note: '«Weihnachten mit der Familie feiern» = celebrar la Navidad en familia.', reward: plus1 },
  { de: 'die Vorfreude', es: 'la ilusión de la espera', note: 'Vor (antes) + Freude (alegría): lo que se siente estos días.', reward: box },
  { de: 'die Bescherung', es: 'la entrega de regalos', note: 'El momento de abrir los regalos, la tarde del 24.', reward: word },
  { de: 'der Weihnachtsmann', es: 'Papá Noel', note: 'Heiligabend: Frohe Weihnachten! Klaus llega con gorro y regalo: skin Bescherung.', reward: { kind: 'skin', skin: 'bescherung' } },
];

/**
 * Puertas que se volvieron a cerrar en una temporada al añadirles una caja dorada (2026: las palabras 2, 5, 7 y 9,
 * que ya habían pasado). Quien ya las había abierto puede abrirlas otra vez y llevarse la caja dorada, una sola vez.
 * No se borra nada de lo abierto: el servidor solo las muestra cerradas hasta que se cobra la caja (server/advent.ts).
 */
export const ADVENT_RECLOSED: Readonly<Record<number, readonly number[]>> = { 2026: [2, 5, 7, 9] };

export interface AdventSeason { /** Año de ese diciembre. */ season: number; /** Última puerta que ya se puede abrir (0 = aún no). */ today: number; open: boolean }
/**
 * Temporada para un día local `YYYY-MM-DD` (Madrid): del 1 de diciembre al 6 de enero.
 * En diciembre se abre hasta la puerta del día (máx. 24); del 25 de diciembre al 6 de enero, todas (para recuperar atrasadas).
 */
export function adventSeason(day: string): AdventSeason {
  const [y, m, d] = day.split('-').map(Number);
  if (!XMAS_ENABLED) return { season: m === 1 ? y - 1 : y, today: 0, open: false };
  if (m === 12) return { season: y, today: Math.min(24, d), open: true };
  if (m === 1 && d <= 6) return { season: y - 1, today: 24, open: true };
  return { season: m === 1 ? y - 1 : y, today: 0, open: false };
}

/** Texto corto del premio (tarjeta, lector de pantalla). */
export function rewardLabel(r: AdventReward): string {
  switch (r.kind) {
    case 'box': return r.gold ? 'Caja dorada de Klaus' : 'Caja de skin de Klaus';
    case 'plus': return r.days === 1 ? '1 día de Plus' : `${r.days} días de Plus`;
    case 'gift': return `Regala ${ADVENT_GIFT_DAYS} días de Plus a un amigo`;
    case 'skin': return 'Skin exclusiva de Klaus';
    default: return 'Palabra del día';
  }
}
