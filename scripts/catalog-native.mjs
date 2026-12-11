// Presentaciones escritas directamente en public/presentaciones (no importadas de ../*.html):
// calcula su huella SHA-256 (con saltos LF, como exige tests/presentations.test.ts) y las inserta o actualiza en catalogo.json
// sin tocar el resto de entradas. Uso: node scripts/catalog-native.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
const dir = resolve(import.meta.dirname, '../public/presentaciones');
const NATIVE = [{
  id: 'mein-alltag', unit: 8, title: 'Mein Alltag · Possessivartikel, Modalverben y verbos separables',
  description: 'Posesivos en Akkusativ, können/müssen/wollen/dürfen/möchten y verbos separables; frases como «Ich muss meinen Bruder anrufen».',
  topics: ['Possessivartikel', 'Modalverben', 'Trennbare Verben'], level: 'A1–A2', source: 'mein-alltag.html (escrita en el repositorio)',
}, {
  id: 'deutsch-ohne-grenzen', unit: 8, title: 'Deutsch ohne Grenzen · Einfach sprechen!',
  description: 'Sprechtraining (75 Minuten): Kommunikationstraining für den Unterricht. Schnelle Fragen, Bildbeschreibung, Rollenspiele mit Überraschungen, freies Sprechen (4–3–2) und Fehlerwerkstatt.',
  topics: ['Sprechen', 'Alltag', 'Wortschatz', 'Satzbau', 'Kommunikation', 'Modalverben', 'Perfekt'], level: 'A1–A2', source: 'deutsch-ohne-grenzen.html (escrita en el repositorio)',
  category: 'Sprechen', kind: 'Unterricht / Kommunikationstraining', duration: '75 Minuten',
}, {
  id: 'business-deutsch', unit: 2, title: 'Business-Deutsch · Verkaufen wie ein Profi',
  description: 'Unterricht (75 Minuten) aus Sicht des Verkäufers: Bedarf ermitteln, Merkmal → Vorteil → Nutzen, Komparativ und Superlativ, Werbung mit Imperativ, Einwände beantworten, Rollenspiele, Pitch und Investorenrunde. Danach 24 Minuten Repaso aus Tema 1 (Akkusativ, Dativ, Perfekt, weil, Modalverben).',
  topics: ['Business', 'Verkaufen', 'Komparativ', 'Superlativ', 'Imperativ', 'Repaso'], level: 'A1–A2', source: 'business-deutsch.html (escrita en el repositorio)',
  category: 'Business', kind: 'Unterricht / Business-Deutsch', duration: '75 Minuten',
}, {
  id: 'auf-die-plaetze', unit: 9, title: 'Auf die Plätze! · Imperativ, Komparativ y Superlativ',
  description: 'Lektion 9 (75 minutos) en un estadio de atletismo: cierra A1 con el imperativo (du, ihr, Sie, bitte y verbos separables) y abre A2 con el comparativo (-er als, so … wie) y el superlativo (am …-sten), con las tablas de las clases de Klaus.',
  topics: ['Imperativ', 'Komparativ', 'Superlativ'], level: 'A1 → A2', source: 'auf-die-plaetze.html (escrita en el repositorio)',
}];
const file = join(dir, 'catalogo.json');
const crlf = readFileSync(file, 'utf8').includes('\r\n');
const catalog = JSON.parse(readFileSync(file, 'utf8'));
for (const e of NATIVE) {
  const path = join(dir, e.id + '.html');
  const html = readFileSync(path, 'utf8').replace(/\r\n?/g, '\n');
  if (/(?:ghp_|github_pat_|sk-proj-)[A-Za-z0-9_]{15,}/.test(html)) throw new Error('Posible credencial en ' + e.id);
  writeFileSync(path, html);
  const item = { id: e.id, unit: e.unit, title: e.title, description: e.description, file: `/presentaciones/${e.id}.html`, topics: e.topics, level: e.level, source: e.source, ...(e.category ? { category: e.category, kind: e.kind, duration: e.duration } : {}), sha256: createHash('sha256').update(html).digest('hex') };
  const i = catalog.findIndex((c) => c.id === e.id);
  if (i >= 0) catalog[i] = item; else catalog.push(item);
}
const out = JSON.stringify(catalog, null, 2) + '\n';
writeFileSync(file, crlf ? out.replace(/\n/g, '\r\n') : out);
console.log(JSON.stringify({ presentaciones: catalog.length, nativas: NATIVE.map((e) => e.id) }));
