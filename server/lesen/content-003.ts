// Leseverstehen 003 — «Reisen, Wohnen und Gesundheit» (A2, un poco más difícil que el 002). Copiado LITERAL de server/lesen/spec-003.md;
// tests/lesen-003.test.ts comprueba que cada texto, pregunta y opción aparece tal cual en el documento y que la clave coincide con su Lösungsschlüssel.
// Como en 001 y 002: LESEN_EXAM se envía al cliente (sin soluciones); LESEN_SECRET nunca sale del servidor antes de corregir.
import type { LesenExam, LesenOption, LesenQuestion, LesenSecret } from '../../shared/lesen.ts';

export const LESEN_SPEC_SHA256 = '0bc141f8d1bb4876e1b415a8871918b6fc519ef1c2b41f3e63caf9c62d5473be';

const RF: LesenOption[] = [{ id: 'R', text: 'Richtig' }, { id: 'F', text: 'Falsch' }];
const tf = (n: number, prompt: string): LesenQuestion => ({ id: `q${n}`, number: n, type: 'truefalse', prompt, options: RF });
const mc = (n: number, prompt: string, a: string, b: string, c: string): LesenQuestion => ({ id: `q${n}`, number: n, type: 'choice', prompt, options: [{ id: 'a', text: a }, { id: 'b', text: b }, { id: 'c', text: c }] });
const ADS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const AD_OPTIONS: LesenOption[] = [...ADS.map((id) => ({ id, text: `Anzeige ${id}` })), { id: '0', text: 'Keine Anzeige (0)' }];
const zu = (n: number, prompt: string): LesenQuestion => ({ id: `q${n}`, number: n, type: 'matching', prompt, options: AD_OPTIONS });

export const LESEN_EXAM: LesenExam = {
  id: 'lesen-003', version: '1', title: 'Leseverstehen 003 — Reisen, Wohnen und Gesundheit', subtitle: 'Simulacro pedagógico original de Deutschtrainer, inspirado en los exámenes A2',
  level: 'A2', minutes: 45, maxPoints: 25,
  disclaimer: 'Simulacro pedagógico de Deutschtrainer. La nota no es una calificación oficial Goethe ni DSD.',
  parts: [
    {
      id: 't1', n: 1, title: 'Ein Schüleraustausch', minutes: 8, kind: 'Richtig / Falsch',
      instruction: ['Lesen Sie den Text. Sind die Aussagen 1–5 richtig oder falsch?'],
      textTitle: 'Drei Wochen in Deutschland',
      text: [
        { t: 'p', text: 'Hallo, ich heiße Marcos, ich komme aus Valencia und bin fünfzehn Jahre alt. Im Oktober war ich drei Wochen in Deutschland, bei meiner Austauschpartnerin Helena und ihrer Familie. Im März kommt Helena dann zu uns nach Spanien.' },
        { t: 'p', text: 'Helenas Familie wohnt nicht in Freiburg selbst, sondern in einem kleinen Dorf, zwanzig Minuten mit dem Bus von der Stadt entfernt. Ich hatte ein eigenes Zimmer unter dem Dach. Von meinem Fenster aus konnte ich bis zum Wald sehen.' },
        { t: 'p', text: 'Vor der Reise hatte ich ein bisschen Angst, weil mein Deutsch noch nicht so gut ist. Aber Helenas Eltern haben langsam und deutlich mit mir gesprochen, und wenn ich ein Wort nicht verstanden habe, haben sie es mir erklärt. Nur Helenas kleinen Bruder Jakob habe ich am Anfang fast nie verstanden, weil er so schnell spricht.' },
        { t: 'p', text: 'Neu war für mich, dass man in Deutschland sehr früh zu Abend isst: bei Helena schon um halb sieben! Zu Hause in Spanien essen wir meistens erst um neun oder halb zehn. Deshalb hatte ich in der ersten Woche abends um zehn schon wieder Hunger.' },
        { t: 'p', text: 'Jeden Morgen bin ich mit Helena zur Schule gefahren. Der Unterricht hat schon um Viertel vor acht angefangen, aber dafür war er an den meisten Tagen schon um eins vorbei. Nur am Dienstag hatten wir bis vier Uhr Unterricht.' },
        { t: 'p', text: 'In der zweiten Woche war ich leider krank. Ich hatte Fieber und musste zwei Tage im Bett bleiben. Helenas Mutter hat mir jeden Tag eine Hühnersuppe gekocht, genau wie meine Oma in Spanien.' },
        { t: 'p', text: 'Am letzten Abend habe ich für die ganze Familie Paella gekocht. Jakob hat dreimal nachgenommen. Ich glaube, er mag die spanische Küche!' },
        { t: 'p', text: 'Marcos' },
      ],
      questions: [
        tf(1, 'Die Gastfamilie von Marcos wohnt mitten in Freiburg.'),
        tf(2, 'Marcos hat Helenas Eltern meistens gut verstanden.'),
        tf(3, 'Die Familie von Marcos isst in Spanien früher zu Abend als Helenas Familie.'),
        tf(4, 'An den meisten Tagen hatte Marcos nachmittags keinen Unterricht.'),
        tf(5, 'Als Marcos krank war, hat seine Oma ihm eine Suppe gekocht.'),
      ],
    },
    {
      id: 't2', n: 2, title: 'Radverleih Seewind', minutes: 8, kind: 'Multiple Choice',
      instruction: ['Lesen Sie die Preise und die Informationen.', 'Wählen Sie die richtige Antwort: a, b oder c.'],
      textTitle: 'Radverleih Seewind — Preise und Informationen',
      text: [
        { t: 'p', text: 'Entdecken Sie den See mit dem Fahrrad! Bei uns finden alle das richtige Rad.' },
        { t: 'table', head: ['Fahrrad', '1 Stunde', '1 Tag', 'Info'], rows: [
          ['Stadtrad', '4 €', '15 €', 'mit Korb'],
          ['Mountainbike', '6 €', '22 €', 'ab 12 Jahren'],
          ['E-Bike', '9 €', '35 €', 'ab 18 Jahren'],
          ['Kinderrad', '3 €', '10 €', 'Kinderhelm gratis'],
          ['Tandem', '8 €', '30 €', 'für zwei Personen'],
        ] },
        { t: 'h', text: 'Wichtige Informationen' },
        { t: 'p', text: 'Von April bis Oktober haben wir jeden Tag von 9 bis 19 Uhr geöffnet. Im Juli und August schließen wir erst um 20 Uhr.' },
        { t: 'p', text: 'Ein Tag bedeutet: von der Öffnung bis zum Ladenschluss. Wer ein Fahrrad erst nach Ladenschluss zurückbringt, bezahlt für jedes Fahrrad einen zweiten Tag.' },
        { t: 'p', text: 'Helme für Erwachsene kosten 2 Euro pro Tag.' },
        { t: 'p', text: 'Gruppen ab fünf Personen bekommen 10 Prozent Rabatt auf den Tagespreis.' },
        { t: 'p', text: 'Bitte bringen Sie einen Ausweis mit. Wir behalten ihn als Pfand, bis Sie das Fahrrad zurückbringen.' },
        { t: 'p', text: 'Wenn es regnet, können Sie Ihre Reservierung bis 9 Uhr am selben Tag kostenlos absagen.' },
      ],
      questions: [
        mc(6, 'Was kostet ein Mountainbike für einen ganzen Tag?', '6 Euro.', '15 Euro.', '22 Euro.'),
        mc(7, 'Lara ist 16 und möchte ein E-Bike leihen. Was ist richtig?', 'Sie darf noch kein E-Bike leihen.', 'Sie braucht dafür nur einen Ausweis.', 'Sie bezahlt 9 Euro für einen ganzen Tag.'),
        mc(8, 'Familie Rieger leiht am Samstagmorgen zwei Stadträder. Sie bringt die Räder erst am Sonntagmorgen zurück. Wie viel bezahlt sie?', '30 Euro.', '60 Euro.', '45 Euro.'),
        mc(9, 'Was passiert mit dem Ausweis?', 'Man zeigt ihn an der Kasse und nimmt ihn wieder mit.', 'Man braucht ihn nur, wenn man ein E-Bike leiht.', 'Er bleibt beim Verleih, bis das Rad wieder da ist.'),
        mc(10, 'Sechs Freunde leihen für einen Tag sechs Stadträder. Was ist richtig?', 'Sie bezahlen zusammen 90 Euro.', 'Sie bekommen 10 Prozent Rabatt.', 'Sie bekommen die Helme kostenlos.'),
      ],
    },
    {
      id: 't3', n: 3, title: 'Welche Anzeige passt?', minutes: 10, kind: 'Zuordnung',
      instruction: ['Lesen Sie die Anzeigen A–H und die Situationen 11–16.', 'Welche Anzeige passt zu welcher Person?', 'Jede Anzeige darf nur einmal verwendet werden.', 'Für eine Situation gibt es keine passende Anzeige.', 'Schreiben Sie dann 0.'],
      textTitle: 'Anzeigen',
      text: [
        { t: 'ad', id: 'A', title: 'WG-Zimmer frei', lines: ['Helles Zimmer in einer Studenten-WG, 14 Quadratmeter, ab 1. September.', '380 Euro im Monat, alles inklusive.', 'Wir suchen eine Studentin oder einen Studenten. Keine Haustiere, Nichtraucher bitte!'] },
        { t: 'ad', id: 'B', title: 'Ferienwohnung Sonnenhang', lines: ['Ruhige Wohnung am See für zwei bis vier Personen, mit Küche und Balkon.', 'Haustiere sind bei uns willkommen.', 'Mindestens drei Nächte, 85 Euro pro Nacht.'] },
        { t: 'ad', id: 'C', title: 'Physiotherapie Bewegt', lines: ['Rückenschmerzen? Rückenkurs für Jugendliche ab 14 Jahren.', 'Acht Termine, immer dienstags um 17 Uhr.', 'Die Krankenkasse bezahlt den Kurs.'] },
        { t: 'ad', id: 'D', title: 'Sprachcafé International', lines: ['Deutsch sprechen und neue Leute kennenlernen!', 'Jeden Donnerstag von 18 bis 20 Uhr in der Stadtbibliothek.', 'Ohne Anmeldung und kostenlos.'] },
        { t: 'ad', id: 'E', title: 'Mitfahrgelegenheit nach Stuttgart', lines: ['Ich fahre jeden Freitag um 15 Uhr von Freiburg nach Stuttgart und am Sonntag zurück.', 'Noch zwei Plätze frei, 12 Euro pro Fahrt.', 'Leider keine Tiere im Auto.'] },
        { t: 'ad', id: 'F', title: 'Umzugshilfe Starke Hände', lines: ['Wir tragen Ihre Kisten und Möbel und bauen Schränke und Betten auf.', 'Mit eigenem Transporter, auch am Wochenende.', 'Ab 35 Euro pro Stunde.'] },
        { t: 'ad', id: 'G', title: 'Erste-Hilfe-Kurs für den Führerschein', lines: ['Samstag von 9 bis 17 Uhr im Jugendzentrum.', 'Ab 15 Jahren, 45 Euro.', 'Nach dem Kurs bekommen Sie eine Bescheinigung.'] },
        { t: 'ad', id: 'H', title: 'Jugendherberge Rheinblick', lines: ['Für Klassenfahrten und Gruppen: Mehrbettzimmer mit Vollpension.', 'Ab 30 Euro pro Person und Nacht.', 'Nur für Gruppen ab zehn Personen.'] },
      ],
      questions: [
        zu(11, 'Simon ist 15 und hat seit Wochen Rückenschmerzen. Er möchte etwas dagegen tun.'),
        zu(12, 'Familie Krüger, zwei Erwachsene und ein Kind, sucht für ihren Urlaub eine Unterkunft für vier Nächte. Ihr Hund soll mitkommen.'),
        zu(13, 'Lucía lernt seit einem Jahr Deutsch und möchte mehr sprechen. Für einen Kurs hat sie kein Geld.'),
        zu(14, 'Malte zieht am Samstag um. Er hat kein Auto, und seine Freunde haben am Wochenende keine Zeit.'),
        zu(15, 'Carla ist 16 und möchte im Frühling den Führerschein für den Motorroller machen. Vorher braucht sie einen Erste-Hilfe-Kurs.'),
        zu(16, 'Zeynep ist 19 und macht eine Ausbildung zur Krankenpflegerin. Sie sucht ab September ein Zimmer in einer WG und möchte ihre Katze mitnehmen.'),
      ],
    },
    {
      id: 't4', n: 4, title: 'Eine E-Mail vom Vermieter', minutes: 10, kind: 'Multiple Choice',
      instruction: ['Lesen Sie die E-Mail.', 'Wählen Sie bei den Aufgaben 17–21 die richtige Antwort.'],
      textTitle: 'Ihre Ankunft in der Ferienwohnung „Seeblick“',
      text: [
        { t: 'meta', rows: [['Von', 'Matthias Sommerfeld'], ['An', 'Familie Rieger'], ['Betreff', 'Ihre Ankunft in der Ferienwohnung „Seeblick“']] },
        { t: 'p', text: 'Liebe Familie Rieger,' },
        { t: 'p', text: 'vielen Dank für Ihre Buchung. Am Samstag beginnt Ihr Urlaub bei uns in Lindau. Hier sind die wichtigsten Informationen für Ihre Ankunft.' },
        { t: 'p', text: 'Sie können ab 16 Uhr in die Wohnung. Leider bin ich an diesem Samstag nicht zu Hause, weil ich zu einer Hochzeit fahre. Deshalb kann ich Ihnen den Schlüssel nicht persönlich geben.' },
        { t: 'p', text: 'Der Schlüssel liegt in einem kleinen Kasten neben der Haustür. Den Code für den Kasten schicke ich Ihnen am Samstagmorgen per SMS. Bitte schreiben Sie mir auch kurz, wenn Sie angekommen sind.' },
        { t: 'p', text: 'Ihre Wohnung ist im ersten Stock. Vor dem Haus dürfen nur Anwohner parken. Hinter dem Haus gibt es aber einen Parkplatz nur für unsere Gäste. Ihr Platz hat die Nummer 3.' },
        { t: 'p', text: 'In der Küche finden Sie Kaffee, Tee, Salz und Öl. Alle anderen Lebensmittel müssen Sie selbst einkaufen. Der nächste Supermarkt ist nur fünf Minuten zu Fuß entfernt, aber am Sonntag hat er geschlossen.' },
        { t: 'p', text: 'Bettwäsche und Handtücher liegen im Schrank im Schlafzimmer. Bitte bringen Sie aber Ihre eigenen Badetücher für den See mit.' },
        { t: 'p', text: 'Am Abreisetag müssen Sie die Wohnung bis 10 Uhr verlassen. Die Endreinigung machen wir. Bitte spülen Sie aber das Geschirr und bringen Sie den Müll zu den Tonnen hinter dem Haus.' },
        { t: 'p', text: 'Wenn Sie Fragen haben, rufen Sie mich gern an. Ab Sonntagabend bin ich wieder in Lindau.' },
        { t: 'p', text: 'Ich wünsche Ihnen eine gute Reise!' },
        { t: 'p', text: 'Viele Grüße' },
        { t: 'p', text: 'Matthias Sommerfeld' },
      ],
      questions: [
        mc(17, 'Warum bekommt Familie Rieger den Schlüssel nicht persönlich von Herrn Sommerfeld?', 'Er ist am Samstag nicht in Lindau.', 'Er hat den Schlüssel verloren.', 'Die Familie kommt erst nach 16 Uhr an.'),
        mc(18, 'Wo soll die Familie ihr Auto parken?', 'Direkt vor dem Haus.', 'Hinter dem Haus auf Platz Nummer 3.', 'Auf dem Parkplatz vom Supermarkt.'),
        mc(19, 'Was soll die Familie selbst mitbringen?', 'Bettwäsche.', 'Kaffee und Tee.', 'Badetücher.'),
        mc(20, 'Was ist über den Supermarkt richtig?', 'Er ist am Sonntag zu.', 'Er ist weit von der Wohnung entfernt.', 'Er bringt die Lebensmittel in die Wohnung.'),
        mc(21, 'Was muss die Familie am Abreisetag machen?', 'Die Küche und das Bad gründlich putzen.', 'Das Geschirr spülen und den Müll wegbringen.', 'Den Schlüssel bis 10 Uhr persönlich abgeben.'),
      ],
    },
    {
      id: 't5', n: 5, title: 'Informationen der Arztpraxis', minutes: 9, kind: 'Multiple Choice',
      instruction: ['Lesen Sie die Informationen einer Arztpraxis.', 'Wählen Sie bei den Aufgaben 22–25 die richtige Antwort.'],
      textTitle: 'Hausarztpraxis am Marktplatz — Informationen für Patienten',
      text: [
        { t: 'h', text: 'Sprechzeiten' },
        { t: 'p', text: 'Montag, Dienstag und Donnerstag: 8 bis 12 Uhr und 15 bis 18 Uhr.' },
        { t: 'p', text: 'Mittwoch und Freitag: nur vormittags von 8 bis 12 Uhr.' },
        { t: 'p', text: 'Samstag und Sonntag: geschlossen.' },
        { t: 'h', text: 'Termine' },
        { t: 'p', text: 'Termine bekommen Sie am Telefon oder auf unserer Internetseite.' },
        { t: 'p', text: 'Wenn Sie plötzlich krank werden, kommen Sie in unsere offene Sprechstunde: jeden Morgen von 8 bis 9 Uhr, ohne Termin. Bitte rechnen Sie mit Wartezeit.' },
        { t: 'h', text: 'Rezepte' },
        { t: 'p', text: 'Sie nehmen regelmäßig ein Medikament und brauchen ein neues Rezept? Bestellen Sie es am Telefon oder online.' },
        { t: 'p', text: 'Sie können das Rezept am nächsten Tag, an dem die Praxis geöffnet ist, ab 11 Uhr an der Anmeldung abholen.' },
        { t: 'h', text: 'Krankmeldung' },
        { t: 'p', text: 'Eine Bescheinigung für die Schule oder für den Arbeitgeber bekommen Sie nur, wenn Sie in die Praxis kommen. Am Telefon können wir leider keine Krankmeldung ausstellen.' },
        { t: 'h', text: 'Was bringe ich mit?' },
        { t: 'p', text: 'Bitte bringen Sie bei jedem ersten Besuch im Quartal Ihre Versichertenkarte mit.' },
        { t: 'p', text: 'Kinder unter 16 Jahren kommen bitte mit einem Elternteil.' },
        { t: 'h', text: 'Urlaub' },
        { t: 'p', text: 'Vom 22. Dezember bis zum 2. Januar ist die Praxis geschlossen.' },
        { t: 'p', text: 'In dieser Zeit hilft Ihnen die Praxis Dr. Brandl in der Bahnhofstraße 8.' },
      ],
      questions: [
        mc(22, 'Frau Kessler möchte am Mittwochnachmittag zum Arzt gehen. Was ist richtig?', 'Das geht nicht, weil die Praxis dann geschlossen ist.', 'Sie muss vorher online einen Termin machen.', 'Sie kann ohne Termin kommen.'),
        mc(23, 'Tarek hat seit heute Nacht hohes Fieber und keinen Termin. Was kann er machen?', 'Am Telefon eine Krankmeldung für die Schule bekommen.', 'Morgens zwischen 8 und 9 Uhr ohne Termin in die Praxis kommen.', 'Am nächsten Tag ab 11 Uhr an die Anmeldung kommen.'),
        mc(24, 'Herr Albers bestellt am Freitag ein neues Rezept. Wann kann er es frühestens abholen?', 'Am Freitag ab 11 Uhr.', 'Am Samstag ab 11 Uhr.', 'Am Montag ab 11 Uhr.'),
        mc(25, 'Luisa ist am Montag, dem 28. Dezember, krank. Was kann sie machen?', 'In die offene Sprechstunde der Praxis am Marktplatz gehen.', 'In die Praxis in der Bahnhofstraße gehen.', 'Am Telefon eine Krankmeldung bekommen.'),
      ],
    },
  ],
};

export const LESEN_SECRET: LesenSecret = {
  // Lösungsschlüssel del documento (Teil 1: R = Richtig, F = Falsch).
  answers: {
    q1: 'F', q2: 'R', q3: 'F', q4: 'R', q5: 'F',
    q6: 'c', q7: 'a', q8: 'b', q9: 'c', q10: 'b',
    q11: 'C', q12: 'B', q13: 'D', q14: 'F', q15: 'G', q16: '0',
    q17: 'a', q18: 'b', q19: 'c', q20: 'a', q21: 'b',
    q22: 'a', q23: 'b', q24: 'c', q25: 'b',
  },
  // Explicación = la frase del texto que lo demuestra (+ por qué cae la trampa cuando la hay).
  explain: {
    q1: '«Helenas Familie wohnt nicht in Freiburg selbst, sondern in einem kleinen Dorf, zwanzig Minuten mit dem Bus von der Stadt entfernt.» nicht … sondern = no … sino.',
    q2: '«Aber Helenas Eltern haben langsam und deutlich mit mir gesprochen…» Al que casi no entendía era a Jakob, el hermano pequeño.',
    q3: 'Es al revés: en casa de Helena cenan «schon um halb sieben» y en España «erst um neun oder halb zehn». schon = ya (pronto); erst = no antes de (tarde).',
    q4: '«…aber dafür war er an den meisten Tagen schon um eins vorbei. Nur am Dienstag hatten wir bis vier Uhr Unterricht.» Solo el martes había clase por la tarde.',
    q5: '«Helenas Mutter hat mir jeden Tag eine Hühnersuppe gekocht, genau wie meine Oma in Spanien.» La sopa la hizo la madre de Helena; la abuela solo es la comparación.',
    q6: 'Tabla: «Mountainbike · 6 € · 22 €». 6 € es el precio por hora (1 Stunde); el día entero (1 Tag) cuesta 22 €.',
    q7: 'Tabla: «E-Bike … ab 18 Jahren». Lara tiene 16, así que todavía no puede. 9 € es el precio por hora, no por día.',
    q8: '«Wer ein Fahrrad erst nach Ladenschluss zurückbringt, bezahlt für jedes Fahrrad einen zweiten Tag.» Dos bicis × 15 € × 2 días = 60 €.',
    q9: '«Wir behalten ihn als Pfand, bis Sie das Fahrrad zurückbringen.» Pfand = fianza, garantía: el carné se queda en la tienda hasta que devuelves la bici.',
    q10: '«Gruppen ab fünf Personen bekommen 10 Prozent Rabatt auf den Tagespreis.» Seis amigos son un grupo: no pagan 90 € sino 81 €. Solo el casco infantil es gratis.',
    q11: 'C · Physiotherapie: «Rückenschmerzen? Rückenkurs für Jugendliche ab 14 Jahren.» Simon tiene 15.',
    q12: 'B · Ferienwohnung: «für zwei bis vier Personen … Haustiere sind bei uns willkommen. Mindestens drei Nächte…» Son tres personas y cuatro noches. E no admite animales y H es solo para grupos.',
    q13: 'D · Sprachcafé: «Deutsch sprechen … Ohne Anmeldung und kostenlos.»',
    q14: 'F · Umzugshilfe: «Wir tragen Ihre Kisten und Möbel … Mit eigenem Transporter, auch am Wochenende.» Malte no tiene coche ni ayuda.',
    q15: 'G · Erste-Hilfe-Kurs für den Führerschein: «Ab 15 Jahren». Carla tiene 16.',
    q16: '0 · El único piso compartido es A, y no encaja dos veces: busca «eine Studentin oder einen Studenten» (Zeynep hace una Ausbildung, formación profesional, no estudia en la universidad) y dice «Keine Haustiere» (ella quiere llevarse a su gata).',
    q17: '«Leider bin ich an diesem Samstag nicht zu Hause, weil ich zu einer Hochzeit fahre.» y «Ab Sonntagabend bin ich wieder in Lindau.» El sábado no está en Lindau.',
    q18: '«Vor dem Haus dürfen nur Anwohner parken. Hinter dem Haus gibt es aber einen Parkplatz nur für unsere Gäste. Ihr Platz hat die Nummer 3.» Anwohner = vecinos residentes.',
    q19: '«Bitte bringen Sie aber Ihre eigenen Badetücher für den See mit.» Las sábanas (Bettwäsche) y las toallas normales ya están en el armario; café y té, en la cocina.',
    q20: '«…aber am Sonntag hat er geschlossen.» geschlossen = zu (cerrado). Está a solo cinco minutos a pie.',
    q21: '«Die Endreinigung machen wir. Bitte spülen Sie aber das Geschirr und bringen Sie den Müll zu den Tonnen hinter dem Haus.»',
    q22: '«Mittwoch und Freitag: nur vormittags von 8 bis 12 Uhr.» El miércoles por la tarde la consulta está cerrada.',
    q23: '«Wenn Sie plötzlich krank werden, kommen Sie in unsere offene Sprechstunde: jeden Morgen von 8 bis 9 Uhr, ohne Termin.» La baja por teléfono no existe: «Am Telefon können wir leider keine Krankmeldung ausstellen.»',
    q24: '«…am nächsten Tag, an dem die Praxis geöffnet ist, ab 11 Uhr…» y «Samstag und Sonntag: geschlossen.» El siguiente día de consulta después del viernes es el lunes.',
    q25: '«Vom 22. Dezember bis zum 2. Januar ist die Praxis geschlossen. In dieser Zeit hilft Ihnen die Praxis Dr. Brandl in der Bahnhofstraße 8.»',
  },
  // Categorías: qué evalúa cada pregunta (comprensión / búsqueda de información, no gramática).
  tags: {
    q1: ['Detailverstehen', 'Wohnen'], q2: ['Detailverstehen', 'Perfekt'], q3: ['Zeitangaben', 'Vergleich'], q4: ['Zeitangaben', 'Schlussfolgern'], q5: ['Detailverstehen', 'Gesundheit'],
    q6: ['Preise', 'Informationssuche'], q7: ['Informationssuche', 'Schlussfolgern'], q8: ['Preise', 'Rechnen'], q9: ['Detailverstehen', 'Wortschatz'], q10: ['Preise', 'Rechnen'],
    q11: ['Informationssuche', 'Gesundheit'], q12: ['Informationssuche', 'Reisen'], q13: ['Informationssuche', 'Detailverstehen'], q14: ['Informationssuche', 'Wohnen'], q15: ['Informationssuche', 'Detailverstehen'], q16: ['Informationssuche', 'Schlussfolgern'],
    q17: ['Nebensätze', 'Schlussfolgern'], q18: ['Detailverstehen', 'Wohnen'], q19: ['Detailverstehen', 'Wortschatz'], q20: ['Wortschatz', 'Detailverstehen'], q21: ['Detailverstehen', 'Wohnen'],
    q22: ['Zeitangaben', 'Gesundheit'], q23: ['Gesundheit', 'Informationssuche'], q24: ['Zeitangaben', 'Schlussfolgern'], q25: ['Zeitangaben', 'Gesundheit'],
  },
};
