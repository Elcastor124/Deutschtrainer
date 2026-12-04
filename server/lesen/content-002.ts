// Leseverstehen 002 — «Einkaufen, Geld und Arbeit» (A2). Copiado LITERAL de server/lesen/spec-002.md;
// tests/lesen-002.test.ts comprueba que cada texto, pregunta y opción aparece tal cual en el documento y que la clave coincide con su Lösungsschlüssel.
// Como en 001: LESEN_EXAM se envía al cliente (sin soluciones); LESEN_SECRET nunca sale del servidor antes de corregir.
import type { LesenExam, LesenOption, LesenQuestion, LesenSecret } from '../../shared/lesen.ts';

export const LESEN_SPEC_SHA256 = '2a5846be0886d5279a3dfe724f94819b8c13deea4cf8e86926c02c1140391950';

const RF: LesenOption[] = [{ id: 'R', text: 'Richtig' }, { id: 'F', text: 'Falsch' }];
const tf = (n: number, prompt: string): LesenQuestion => ({ id: `q${n}`, number: n, type: 'truefalse', prompt, options: RF });
const mc = (n: number, prompt: string, a: string, b: string, c: string): LesenQuestion => ({ id: `q${n}`, number: n, type: 'choice', prompt, options: [{ id: 'a', text: a }, { id: 'b', text: b }, { id: 'c', text: c }] });
const ADS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const AD_OPTIONS: LesenOption[] = [...ADS.map((id) => ({ id, text: `Anzeige ${id}` })), { id: '0', text: 'Keine Anzeige (0)' }];
const zu = (n: number, prompt: string): LesenQuestion => ({ id: `q${n}`, number: n, type: 'matching', prompt, options: AD_OPTIONS });

export const LESEN_EXAM: LesenExam = {
  id: 'lesen-002', version: '1', title: 'Leseverstehen 002 — Einkaufen, Geld und Arbeit', subtitle: 'Simulacro pedagógico original de Deutschtrainer, inspirado en los exámenes A2',
  level: 'A2', minutes: 45, maxPoints: 25,
  disclaimer: 'Simulacro pedagógico de Deutschtrainer. La nota no es una calificación oficial Goethe ni DSD.',
  parts: [
    {
      id: 't1', n: 1, title: 'Mein erster Ferienjob', minutes: 8, kind: 'Richtig / Falsch',
      instruction: ['Lesen Sie den Text. Sind die Aussagen 1–5 richtig oder falsch?'],
      textTitle: 'Mein Sommer in der Eisdiele',
      text: [
        { t: 'p', text: 'Hallo, ich bin Emil und ich bin 16 Jahre alt. In diesem Sommer habe ich zum ersten Mal mein eigenes Geld verdient.' },
        { t: 'p', text: 'Vier Wochen lang habe ich in der Eisdiele „Venezia“ in meiner Stadt gearbeitet. Ich habe von Dienstag bis Samstag gearbeitet, immer von 13 bis 18 Uhr. Sonntags und montags hatte ich frei.' },
        { t: 'p', text: 'Am ersten Tag durfte ich noch kein Eis verkaufen. Ich habe nur die Tische sauber gemacht und Geschirr gespült. Ab dem zweiten Tag habe ich dann Eis verkauft. Das war viel schöner, weil ich mit den Kunden sprechen konnte.' },
        { t: 'p', text: 'Die meisten Kunden waren sehr nett. Nur einmal hat ein Mann laut geschimpft, weil er zu lange warten musste. Meine Chefin, Frau Rossi, hat mir dann geholfen.' },
        { t: 'p', text: 'Ich habe 11 Euro pro Stunde bekommen. Mit dem Trinkgeld waren es am Ende fast 1.200 Euro. Einen Teil habe ich auf mein Sparkonto gebracht. Von dem Rest habe ich mir ein gebrauchtes Handy gekauft.' },
        { t: 'p', text: 'Nächsten Sommer möchte ich wieder in der Eisdiele arbeiten. Aber vorher muss ich noch etwas lernen: Frau Rossi sagt, dass ich schneller rechnen muss!' },
        { t: 'p', text: 'Emil' },
      ],
      questions: [
        tf(1, 'Emil hat im Sommer vier Wochen in einer Eisdiele gearbeitet.'),
        tf(2, 'Emil hat jeden Tag in der Eisdiele gearbeitet.'),
        tf(3, 'Am ersten Tag hat Emil schon Eis verkauft.'),
        tf(4, 'Ein Kunde war unfreundlich, weil er lange warten musste.'),
        tf(5, 'Emil hat sein ganzes Geld für ein neues Handy ausgegeben.'),
      ],
    },
    {
      id: 't2', n: 2, title: 'Elektromarkt Blitz', minutes: 8, kind: 'Multiple Choice',
      instruction: ['Lesen Sie die Angebote und die Informationen.', 'Wählen Sie die richtige Antwort: a, b oder c.'],
      textTitle: 'Angebote der Woche',
      text: [
        { t: 'p', text: 'Diese Woche bei Elektromarkt Blitz: Gute Technik für wenig Geld!' },
        { t: 'table', head: ['Produkt', 'Alter Preis', 'Neuer Preis', 'Info'], rows: [
          ['Kopfhörer „Sound 2“', '59 €', '39 €', 'in Schwarz und Weiß'],
          ['Lautsprecher „Party Box“', '89 €', '69 €', 'nur online'],
          ['Smartwatch „Fit 3“', '129 €', '99 €', 'nur 20 Stück'],
          ['Tablet „Tab 10“', '249 €', '199 €', 'mit Hülle gratis'],
          ['USB-Ladegerät', '19 €', '12 €', 'ab 2 Stück: 10 € pro Stück'],
        ] },
        { t: 'h', text: 'Wichtige Informationen' },
        { t: 'p', text: 'Unsere Öffnungszeiten: Montag bis Freitag von 9 bis 20 Uhr, Samstag von 9 bis 18 Uhr.' },
        { t: 'p', text: 'Sie können alle Produkte innerhalb von 14 Tagen zurückgeben. Bitte bringen Sie den Kassenbon und die Originalverpackung mit.' },
        { t: 'p', text: 'Lieferung nach Hause: Ab 50 Euro liefern wir kostenlos. Unter 50 Euro kostet die Lieferung 4,90 Euro.' },
        { t: 'p', text: 'Schüler bekommen mit Schülerausweis 5 Prozent Rabatt. Das gilt nicht für die Angebote der Woche.' },
      ],
      questions: [
        mc(6, 'Wie viel kostet die Smartwatch diese Woche?', '129 Euro.', '99 Euro.', '69 Euro.'),
        mc(7, 'Welches Produkt kann man nur im Internet kaufen?', 'Den Lautsprecher.', 'Die Kopfhörer.', 'Das Tablet.'),
        mc(8, 'Was bekommt man gratis, wenn man das Tablet kauft?', 'Ein Ladegerät.', 'Kopfhörer.', 'Eine Hülle.'),
        mc(9, 'Was braucht man, wenn man ein Produkt zurückgeben möchte?', 'Den Schülerausweis.', 'Nichts, man bekommt das Geld immer zurück.', 'Den Kassenbon und die Originalverpackung.'),
        mc(10, 'Eine Schülerin kauft die Kopfhörer „Sound 2“ mit ihrem Schülerausweis. Wie viel bezahlt sie?', '39 Euro.', '37,05 Euro.', '59 Euro.'),
      ],
    },
    {
      id: 't3', n: 3, title: 'Welche Anzeige passt?', minutes: 10, kind: 'Zuordnung',
      instruction: ['Lesen Sie die Anzeigen A–H und die Situationen 11–16.', 'Welche Anzeige passt zu welcher Person?', 'Jede Anzeige darf nur einmal verwendet werden.', 'Für eine Situation gibt es keine passende Anzeige.', 'Schreiben Sie dann 0.'],
      textTitle: 'Anzeigen',
      text: [
        { t: 'ad', id: 'A', title: 'Bäckerei Krume', lines: ['Wir suchen Aushilfen für Samstag, 6 bis 12 Uhr.', 'Du musst mindestens 16 Jahre alt sein.', 'Wir bezahlen 11 Euro pro Stunde.'] },
        { t: 'ad', id: 'B', title: 'Tierheim Pfotenglück', lines: ['Wer geht mit unseren Hunden spazieren?', 'Jeden Nachmittag von 15 bis 17 Uhr.', 'Ehrenamtlich, ohne Bezahlung, ab 14 Jahren.'] },
        { t: 'ad', id: 'C', title: 'Nachhilfe-Netz', lines: ['Schüler helfen Schülern!', 'Du bist gut in Englisch oder Mathe? Gib Nachhilfe und verdiene 10 Euro pro Stunde.', 'Ab Klasse 9.'] },
        { t: 'ad', id: 'D', title: 'Repair-Café', lines: ['Kaputt? Nicht wegwerfen!', 'Jeden ersten Samstag im Monat reparieren wir zusammen Lampen, Toaster, Radios und Kleidung.', 'Kostenlos, eine kleine Spende ist willkommen.'] },
        { t: 'ad', id: 'E', title: 'Kinderflohmarkt in der Sonnenschule', lines: ['Verkaufe deine alten Spielsachen, Comics und Bücher!', 'Sonntag, 10 bis 14 Uhr, in der Turnhalle.', 'Ein Tisch kostet 5 Euro. Anmeldung bis Donnerstag.'] },
        { t: 'ad', id: 'F', title: 'Mode-Kiste', lines: ['Gebrauchte Kleidung für wenig Geld.', 'Wir kaufen auch deine Kleidung: Bring sie sauber vorbei!', 'Montag bis Freitag, 10 bis 18 Uhr.'] },
        { t: 'ad', id: 'G', title: 'Fahrradkurier Flink', lines: ['Du fährst gern Fahrrad und bist mindestens 18 Jahre alt?', 'Wir suchen Fahrer für Essenslieferungen.', 'Abends und am Wochenende.'] },
        { t: 'ad', id: 'H', title: 'Volkshochschule', lines: ['Computerkurs für Anfänger: Tabellen und Präsentationen.', 'Fünf Termine, immer mittwochs von 18 bis 20 Uhr.', 'Der Kurs kostet 45 Euro.'] },
      ],
      questions: [
        zu(11, 'Mia ist 16 und möchte am Samstagvormittag in einem Geschäft Geld verdienen.'),
        zu(12, 'Jonas hat einen alten Toaster. Er funktioniert nicht mehr, aber Jonas möchte ihn nicht wegwerfen.'),
        zu(13, 'Elif ist in der zehnten Klasse und sehr gut in Mathe. Sie sucht einen Job.'),
        zu(14, 'Tim möchte seine alten Comics und Spielsachen verkaufen.'),
        zu(15, 'Hannah ist 15 und möchte mit Tieren arbeiten. Geld ist für sie nicht wichtig.'),
        zu(16, 'Leo ist 16. Er möchte abends als Fahrradkurier Geld verdienen.'),
      ],
    },
    {
      id: 't4', n: 4, title: 'Eine E-Mail zum Praktikum', minutes: 10, kind: 'Multiple Choice',
      instruction: ['Lesen Sie die E-Mail.', 'Wählen Sie bei den Aufgaben 17–21 die richtige Antwort.'],
      textTitle: 'Ihr Praktikum in der Buchhandlung',
      text: [
        { t: 'meta', rows: [['Von', 'Sandra Keller'], ['An', 'Selin Demir'], ['Betreff', 'Ihr Praktikum in der Buchhandlung']] },
        { t: 'p', text: 'Liebe Frau Demir,' },
        { t: 'p', text: 'wir freuen uns, dass Sie Ihr Schülerpraktikum bei uns in der Buchhandlung Seitenweise machen. Hier sind die wichtigsten Informationen.' },
        { t: 'p', text: 'Ihr Praktikum dauert zwei Wochen. Sie arbeiten von Montag bis Freitag, jeden Tag von 9 bis 15 Uhr. Am Samstag müssen Sie nicht kommen.' },
        { t: 'p', text: 'Bitte kommen Sie am ersten Tag schon um 8:45 Uhr. Gehen Sie nicht durch den Haupteingang, sondern durch die kleine Tür neben dem Parkplatz. Dort wartet Herr Brandt auf Sie. Er ist Ihr Betreuer.' },
        { t: 'p', text: 'In der ersten Woche lernen Sie unser Lager kennen und packen neue Bücher aus. In der zweiten Woche arbeiten Sie auch im Verkauf und beraten Kunden in der Kinderbuch-Abteilung. An der Kasse arbeiten nur unsere Mitarbeiter.' },
        { t: 'p', text: 'Sie brauchen keine besondere Kleidung. Bitte tragen Sie aber bequeme Schuhe, weil Sie viel stehen werden. Ein Namensschild bekommen Sie von uns.' },
        { t: 'p', text: 'Die Mittagspause ist von 12 bis 12:30 Uhr. In unserem Pausenraum gibt es einen Kühlschrank und eine Mikrowelle. Getränke sind für alle Mitarbeiter kostenlos.' },
        { t: 'p', text: 'Wenn Sie krank sind, rufen Sie bitte vor 9 Uhr im Geschäft an. Eine E-Mail reicht leider nicht.' },
        { t: 'p', text: 'Wir freuen uns auf Sie!' },
        { t: 'p', text: 'Mit freundlichen Grüßen' },
        { t: 'p', text: 'Sandra Keller' },
        { t: 'p', text: 'Buchhandlung Seitenweise' },
      ],
      questions: [
        mc(17, 'Wann soll Selin am ersten Tag in der Buchhandlung sein?', 'Um 8:45 Uhr.', 'Um 9 Uhr.', 'Um 15 Uhr.'),
        mc(18, 'Wo soll Selin am ersten Tag in das Geschäft gehen?', 'Durch den Haupteingang.', 'Durch die Tür neben dem Parkplatz.', 'Durch das Lager.'),
        mc(19, 'Was macht Selin in der zweiten Woche?', 'Sie packt nur Bücher aus.', 'Sie arbeitet an der Kasse.', 'Sie berät Kunden bei den Kinderbüchern.'),
        mc(20, 'Was soll Selin tragen?', 'Ein Namensschild von zu Hause.', 'Elegante Kleidung.', 'Bequeme Schuhe.'),
        mc(21, 'Was muss Selin machen, wenn sie krank ist?', 'Vor 9 Uhr im Geschäft anrufen.', 'Eine E-Mail schreiben.', 'Herrn Brandt am Abend eine Nachricht schicken.'),
      ],
    },
    {
      id: 't5', n: 5, title: 'Häufige Fragen im Online-Shop', minutes: 9, kind: 'Multiple Choice',
      instruction: ['Sie möchten in einem Online-Shop Sportsachen bestellen.', 'Lesen Sie die häufigen Fragen und wählen Sie die richtige Antwort.'],
      textTitle: 'Sportwelt24 — Häufige Fragen',
      text: [
        { t: 'h', text: '1. Wie lange dauert die Lieferung?' },
        { t: 'p', text: 'Normalerweise bekommen Sie Ihr Paket in zwei bis drei Werktagen.' },
        { t: 'p', text: 'Mit der Express-Lieferung kommt es schon am nächsten Tag. Express kostet 7,90 Euro.' },
        { t: 'h', text: '2. Muss ich für die Lieferung bezahlen?' },
        { t: 'p', text: 'Ab einem Einkaufswert von 40 Euro ist die normale Lieferung kostenlos.' },
        { t: 'p', text: 'Unter 40 Euro bezahlen Sie 3,95 Euro.' },
        { t: 'h', text: '3. Wie kann ich bezahlen?' },
        { t: 'p', text: 'Sie können mit Kreditkarte, per Überweisung oder auf Rechnung bezahlen.' },
        { t: 'p', text: 'Auf Rechnung können nur Kunden ab 18 Jahren bezahlen.' },
        { t: 'h', text: '4. Kann ich Produkte zurückschicken?' },
        { t: 'p', text: 'Ja, Sie haben 30 Tage Zeit. Die Produkte müssen neu und ungewaschen sein.' },
        { t: 'p', text: 'Die Rücksendung ist kostenlos. Benutzen Sie bitte das Etikett im Paket.' },
        { t: 'h', text: '5. Was mache ich, wenn etwas kaputt ist?' },
        { t: 'p', text: 'Bitte schreiben Sie uns innerhalb von sieben Tagen eine E-Mail mit einem Foto.' },
        { t: 'p', text: 'Wir schicken Ihnen dann sofort ein neues Produkt.' },
        { t: 'h', text: '6. Haben Sie auch ein Geschäft?' },
        { t: 'p', text: 'Nein, wir verkaufen nur online.' },
        { t: 'p', text: 'Unser Kundenservice ist von Montag bis Freitag von 8 bis 18 Uhr am Telefon erreichbar.' },
      ],
      questions: [
        mc(22, 'Felix bestellt Sportschuhe für 35 Euro mit der normalen Lieferung. Was kostet die Lieferung?', 'Nichts.', '3,95 Euro.', '7,90 Euro.'),
        mc(23, 'Wer darf auf Rechnung bezahlen?', 'Alle Kunden.', 'Nur Kunden mit Kreditkarte.', 'Nur Kunden ab 18 Jahren.'),
        mc(24, 'Was ist bei einer Rücksendung richtig?', 'Man hat nur 14 Tage Zeit.', 'Die Rücksendung kostet nichts.', 'Man darf die Kleidung vorher waschen.'),
        mc(25, 'Ein Produkt ist kaputt angekommen. Was soll man machen?', 'Innerhalb von sieben Tagen eine E-Mail mit Foto schreiben.', 'Das Produkt in das Geschäft bringen.', 'Am Wochenende den Kundenservice anrufen.'),
      ],
    },
  ],
};

export const LESEN_SECRET: LesenSecret = {
  // Lösungsschlüssel del documento (Teil 1: R = Richtig, F = Falsch).
  answers: {
    q1: 'R', q2: 'F', q3: 'F', q4: 'R', q5: 'F',
    q6: 'b', q7: 'a', q8: 'c', q9: 'c', q10: 'a',
    q11: 'A', q12: 'D', q13: 'C', q14: 'E', q15: 'B', q16: '0',
    q17: 'a', q18: 'b', q19: 'c', q20: 'c', q21: 'a',
    q22: 'b', q23: 'c', q24: 'b', q25: 'a',
  },
  // Explicación = la frase del texto que lo demuestra (+ por qué cae la trampa cuando la hay).
  explain: {
    q1: '«Vier Wochen lang habe ich in der Eisdiele „Venezia“ in meiner Stadt gearbeitet.» Fue en verano: «In diesem Sommer…».',
    q2: '«Ich habe von Dienstag bis Samstag gearbeitet … Sonntags und montags hatte ich frei.» No trabajaba todos los días.',
    q3: '«Am ersten Tag durfte ich noch kein Eis verkaufen. Ich habe nur die Tische sauber gemacht und Geschirr gespült.»',
    q4: '«Nur einmal hat ein Mann laut geschimpft, weil er zu lange warten musste.» schimpfen = quejarse a gritos.',
    q5: '«Einen Teil habe ich auf mein Sparkonto gebracht. Von dem Rest habe ich mir ein gebrauchtes Handy gekauft.» Ni todo el dinero ni un móvil nuevo (gebraucht = de segunda mano).',
    q6: 'Tabla: «Smartwatch „Fit 3“ · 129 € · 99 €». 129 € es el precio antiguo (Alter Preis).',
    q7: 'Tabla: «Lautsprecher „Party Box“ … nur online». nur online = solo en internet.',
    q8: 'Tabla: «Tablet „Tab 10“ … mit Hülle gratis». Hülle = funda.',
    q9: '«Bitte bringen Sie den Kassenbon und die Originalverpackung mit.» Kassenbon = ticket de compra.',
    q10: '«Schüler bekommen mit Schülerausweis 5 Prozent Rabatt. Das gilt nicht für die Angebote der Woche.» Los auriculares están en oferta, así que paga el precio nuevo: 39 €.',
    q11: 'A · Bäckerei Krume: «Aushilfen für Samstag, 6 bis 12 Uhr … mindestens 16 Jahre». G también es trabajo, pero pide 18 años y es por la tarde-noche.',
    q12: 'D · Repair-Café: «Kaputt? Nicht wegwerfen! … reparieren wir zusammen Lampen, Toaster…».',
    q13: 'C · Nachhilfe-Netz: «Du bist gut in Englisch oder Mathe? … verdiene 10 Euro pro Stunde. Ab Klasse 9.» Elif está en 10.º.',
    q14: 'E · Kinderflohmarkt: «Verkaufe deine alten Spielsachen, Comics und Bücher!» F compra ropa, no cómics.',
    q15: 'B · Tierheim: «Wer geht mit unseren Hunden spazieren? … Ehrenamtlich, ohne Bezahlung, ab 14 Jahren.» Hannah tiene 15 y el dinero no le importa.',
    q16: '0 · Fahrradkurier Flink (G) pide «mindestens 18 Jahre». Leo tiene 16: ningún anuncio encaja.',
    q17: '«Bitte kommen Sie am ersten Tag schon um 8:45 Uhr.» Las 9 es la hora normal de empezar; las 15, la de salir.',
    q18: '«Gehen Sie nicht durch den Haupteingang, sondern durch die kleine Tür neben dem Parkplatz.» nicht … sondern = no … sino.',
    q19: '«In der zweiten Woche arbeiten Sie auch im Verkauf und beraten Kunden in der Kinderbuch-Abteilung. An der Kasse arbeiten nur unsere Mitarbeiter.»',
    q20: '«Bitte tragen Sie aber bequeme Schuhe, weil Sie viel stehen werden. Ein Namensschild bekommen Sie von uns.» No necesita ropa especial.',
    q21: '«Wenn Sie krank sind, rufen Sie bitte vor 9 Uhr im Geschäft an. Eine E-Mail reicht leider nicht.»',
    q22: '35 € es menos de 40 €: «Unter 40 Euro bezahlen Sie 3,95 Euro.» 7,90 € es el precio del envío Express.',
    q23: '«Auf Rechnung können nur Kunden ab 18 Jahren bezahlen.» auf Rechnung = pagar después con factura.',
    q24: '«Die Rücksendung ist kostenlos.» Son 30 días (no 14) y los productos tienen que estar «ungewaschen» (sin lavar).',
    q25: '«Bitte schreiben Sie uns innerhalb von sieben Tagen eine E-Mail mit einem Foto.» No hay tienda física («wir verkaufen nur online») y el servicio al cliente no abre el fin de semana.',
  },
  // Categorías: qué evalúa cada pregunta (comprensión / búsqueda de información, no gramática).
  tags: {
    q1: ['Detailverstehen', 'Arbeit'], q2: ['Zeitangaben', 'Arbeit'], q3: ['Detailverstehen', 'Perfekt'], q4: ['Detailverstehen', 'Nebensätze'], q5: ['Geld', 'Detailverstehen'],
    q6: ['Preise', 'Informationssuche'], q7: ['Informationssuche', 'Einkaufen'], q8: ['Informationssuche', 'Wortschatz'], q9: ['Einkaufen', 'Detailverstehen'], q10: ['Preise', 'Detailverstehen'],
    q11: ['Informationssuche', 'Arbeit'], q12: ['Informationssuche', 'Wortschatz'], q13: ['Informationssuche', 'Arbeit'], q14: ['Informationssuche', 'Einkaufen'], q15: ['Informationssuche', 'Arbeit'], q16: ['Informationssuche', 'Detailverstehen'],
    q17: ['Zeitangaben', 'Detailverstehen'], q18: ['Detailverstehen', 'Arbeit'], q19: ['Arbeit', 'Detailverstehen'], q20: ['Detailverstehen', 'Wortschatz'], q21: ['Modalverben', 'Zeitangaben'],
    q22: ['Preise', 'Informationssuche'], q23: ['Geld', 'Modalverben'], q24: ['Einkaufen', 'Detailverstehen'], q25: ['Einkaufen', 'Modalverben'],
  },
};
