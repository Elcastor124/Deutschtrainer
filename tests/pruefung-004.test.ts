// Prüfung A2 «Freizeit, Essen und Feste» (/examenes, bloque 6): Teil 1 Hörverstehen 004 (15 textos cortos) y Teil 2 Schreiben,
// que se hace en Schreibt mit Klaus con dos tareas cortas y guiadas: estructura, tres puntos y lo que hace bueno el texto.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WRITING_TASKS, taskById } from '../shared/klaus-content.ts';
import { mockDetect } from '../server/ai/mock-llm.ts';

const src = (f: string) => readFileSync(join(import.meta.dirname, '..', f), 'utf8');
const exam = WRITING_TASKS.filter((t) => t.exam?.exam === 'p004');

describe('Prüfung A2 004 · Schreiben (tareas de Schreibt mit Klaus)', () => {
  it('dos Aufgaben en orden: una Nachricht y una E-Mail, de nivel A2, que se pueden guardar como borrador (taskById)', () => {
    expect(exam.map((t) => t.id)).toEqual(['a2-p004-nachricht', 'a2-p004-email']);
    expect(exam.map((t) => t.exam!.step)).toEqual([1, 2]);
    for (const t of exam) { expect(t.level).toBe('A2'); expect(t.exam!.of).toBe(2); expect(taskById(t.id)).toBe(t); }
  });
  it('textos cortos y sencillos: 20–35 y 30–50 palabras, tres puntos cada uno; 15 + 30 = 45 minutos', () => {
    expect(exam.map((t) => [t.minWords, t.maxWords])).toEqual([[20, 35], [30, 50]]);
    for (const t of exam) expect(t.points).toHaveLength(3);
    expect(exam.reduce((s, t) => s + t.exam!.minutes, 0)).toBe(45);
  });
  it('cada tarea da la estructura: empieza por la Anrede, un paso por cada punto y acaba en el Gruß', () => {
    for (const t of exam) {
      const parts = t.exam!.structure.map((s) => s.part);
      expect(parts[0]).toBe('Anrede'); expect(parts[parts.length - 1]).toBe('Gruß');
      for (const n of [1, 2, 3]) expect(parts).toContain(`Punkt ${n}`);
      for (const s of t.exam!.structure) expect(s.de.trim().length).toBeGreaterThan(5);
      // Tras la Anrede con coma se sigue en minúscula; tras la fórmula de despedida no va coma (Liebe Grüße + nombre).
      expect(t.exam!.structure.find((s) => s.part === 'Punkt 1')!.de).toMatch(/^\p{Ll}/u);
      expect(t.exam!.structure.find((s) => s.part === 'Gruß')!.de).not.toMatch(/Grüße,/);
    }
  });
  it('lo que hace bueno el texto: los puntos, saludo y despedida, la extensión y la revisión de Klaus sin fallos pendientes', () => {
    for (const t of exam) {
      const autos = t.exam!.criteria.map((c) => c.auto).filter(Boolean);
      expect(autos).toEqual(['open-close', 'words', 'klaus']);
      expect(t.exam!.criteria[0].es).toMatch(/tres puntos/);
      expect(t.exam!.criteria.find((c) => c.auto === 'words')!.es).toContain(`${t.minWords} y ${t.maxWords}`);
    }
  });
  it('la E-Mail contesta a la fiesta del Hörverstehen (Teil 2) sin chivar la respuesta de la Aufgabe 3 (día y hora)', () => {
    const spec = src('server/horen/spec-004.md');
    expect(spec).toContain('Also: Samstag ab sieben Uhr bei mir zu Hause.');
    const mail = taskById('a2-p004-email')!;
    expect(mail.exam!.situation).toContain('Jonas hat dich zu seiner Geburtstagsparty eingeladen.');
    expect(JSON.stringify(mail)).not.toMatch(/Samstag|sieben Uhr|19 Uhr/);
    expect(spec).toContain('Den habe ich schon gesehen.'); // Ben y el cine (Teil 4) = la cita de la Nachricht
    expect(taskById('a2-p004-nachricht')!.exam!.situation).toContain('mit Ben im Kino');
  });
  it('Schreibt abre la tarea con /escribir?tarea=… y enseña la tarea de examen con su navegación entre Aufgaben', () => {
    const s = src('src/views/Schreibt.tsx');
    expect(s).toContain("get('tarea')");
    expect(s).toContain('function ExamTask(');
    expect(s).toContain('history.replaceState(null, \'\', `/escribir?tarea=${id}`)');
    expect(s).toMatch(/back=\{entry \? `\/escribir\?tarea=\$\{entry\}` : '\/escribir'\}/);
  });
});

describe('Prüfung A2 004 · la corrección básica (sin IA o con la IA saturada) pilla el fallo típico de la tarea', () => {
  it('«weil/dass» + verbo en segunda posición se marca con cualquier sujeto y verbo frecuente; el orden correcto no', () => {
    expect(mockDetect('Ich kann nicht kommen, weil ich habe Fieber.')[0]).toMatchObject({ original: 'weil ich habe', suggestion: 'weil ich … habe', category: 'word_order' });
    expect(mockDetect('weil ich bin müde')[0]).toMatchObject({ original: 'weil ich bin', suggestion: 'weil ich … bin' });
    expect(mockDetect('Weil er muss arbeiten, kommt er nicht.')[0]).toMatchObject({ original: 'Weil er muss' });
    expect(mockDetect('Ich weiß, dass du hast Zeit.')[0]).toMatchObject({ original: 'dass du hast' });
    for (const ok of ['Ich kann nicht kommen, weil ich Fieber habe.', 'Ich bleibe zu Hause, weil ich krank bin.', 'Ich komme gern, denn ich habe Zeit.']) expect(mockDetect(ok), ok).toEqual([]);
  });
});

describe('Prüfung A2 004 · /examenes', () => {
  it('bloque 6 = este examen: Hören 004 (con sala) y después Schreiben en Schreibt (sin sala); B1 pasa al 7', () => {
    const hub = src('src/views/ExamHub.tsx');
    expect(hub).toContain("{ n: 6, level: 'A2', title: 'Prüfung A2 — Freizeit, Essen und Feste', href: '/examenes/horen-004?modo=practica', room: '/examenes/horen-004'");
    expect(hub).toContain("{ label: 'Teil 2 · Schreiben · 45 min · Nachricht + E-Mail', href: '/escribir?tarea=a2-p004-nachricht'");
    expect(hub).toContain("{ n: 7, level: 'B1', title: 'Próximamente'");
    expect(hub).toContain('{s.room && <a className="dt-link"');
  });
  it('Hören 004 tiene ruta, título, configuración de 15 Teile y al terminar lleva a la escritura', () => {
    expect(src('src/App.tsx')).toContain('screen = <Horen exam="004" />');
    expect(src('shared/routes.ts')).toContain("[/^\\/examenes\\/horen-004\\/?$/, 'Prüfung A2 · Hören · Freizeit, Essen und Feste', null]");
    const h = src('src/views/Horen.tsx');
    expect(h).toContain("'004': { n: '004', base: '/examenes/horen-004', api: '/api/horen-004/'");
    expect(h).toContain("next: { href: '/escribir?tarea=a2-p004-nachricht', label: 'Weiter zu Teil 2 · Schreiben →' }");
    const teile = h.match(/'004':[\s\S]*?teile: \[([^\]]*)\]/)![1].split("', '");
    expect(teile).toHaveLength(15);
    const index = src('server/index.ts');
    expect(index).toContain("createHorenHandler({ dataDir: DATA_DIR, guard, content: HOREN_CONTENTS['004'] })");
    expect(index).toContain('if (horen004Handler(req, res)) return;');
    expect(index).toContain('horen004Handler.sweep(at)');
  });
});
