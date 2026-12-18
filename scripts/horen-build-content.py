"""Builds server/horen/content-<id>.ts from the teacher's spec (server/horen/spec-<id>.md).

python scripts/horen-build-content.py          # Hörverstehen 001
python scripts/horen-build-content.py 002      # Hörverstehen 002
python scripts/horen-build-content.py 003      # Hörverstehen 003
python scripts/horen-build-content.py 004      # Hörverstehen 004 (15 Teile, one short track each)

The spec is the single source of truth: questions, options, transcripts and the answer key are
parsed verbatim, never retyped. Evidence sentences (shown only after the exam) must appear
literally in the transcript of the matching audio, and every key must be one of the options;
the build fails otherwise. Output is server-only: never import it from src/.
"""
import hashlib, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# Speaker → Edge TTS voice. Voices are distinct within every dialogue; the boy/girl roles get
# the lighter voices. Monologues keep one consistent voice per person.
VOICES = {
    'Mädchen': ('de-DE-AmalaNeural', '+0Hz'), 'Mann': ('de-DE-ConradNeural', '+0Hz'),
    'Mutter': ('de-DE-KatjaNeural', '+0Hz'), 'Junge': ('de-DE-KillianNeural', '+0Hz'),
    'Verkäuferin': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'), 'Trainer': ('de-DE-ConradNeural', '+0Hz'),
    'Lukas': ('de-DE-KillianNeural', '+0Hz'), 'Lehrerin': ('de-DE-KatjaNeural', '+0Hz'),
    'Emma': ('de-DE-AmalaNeural', '+0Hz'), 'Mia': ('de-DE-AmalaNeural', '+0Hz'),
    'Vater': ('de-DE-FlorianMultilingualNeural', '+0Hz'), 'Anna': ('de-DE-AmalaNeural', '+0Hz'),
    'Ben': ('de-DE-KillianNeural', '+0Hz'), 'Nora': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'),
    'Mila': ('de-DE-AmalaNeural', '+0Hz'), 'Jonas': ('de-DE-KillianNeural', '+0Hz'),
    'Ece': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'), 'Luis': ('de-DE-FlorianMultilingualNeural', '+0Hz'),
    'Lea': ('de-DE-KatjaNeural', '+0Hz'), 'Tim': ('de-DE-ConradNeural', '+0Hz'),
    'Sprecher': ('de-DE-FlorianMultilingualNeural', '+0Hz'),
}

# Sentences quoted in the post-exam review. Each must occur literally in its audio's transcript.
EVIDENCE = {
    1: ['Der nächste Bus fährt um zwanzig nach acht.', 'Der Bus um zehn nach acht ist leider schon weg.'],
    2: ['Nein, die gehört meinem Bruder. Meine Jacke ist rot.', 'Ach ja! Deine rote hängt an der Tür.'],
    3: ['Aber Apfelsaft haben wir heute leider nicht mehr.', 'Hm, nein. Dann nehme ich lieber eine Flasche Wasser.'],
    4: ['Nein, mir geht es gut. Aber meine kleine Schwester hat einen Arzttermin.', 'Deshalb muss ich mit meiner Schwester zum Arzt gehen.'],
    5: ['Wir beginnen nur etwas später, nämlich um halb fünf.', 'Um halb fünf? Also um sechzehn Uhr dreißig?'],
    6: ['Samstags öffnet sie um neun Uhr und schließt schon um dreizehn Uhr.', 'Dann gehen wir am besten am Samstagmorgen.'],
    7: ['Am Samstag bin ich erst um neun Uhr aufgestanden.'],
    8: ['Obwohl es geregnet hat, wollten wir nicht nach Hause gehen.'],
    9: ['Sein Fahrrad war kaputt. Wir haben zusammen das Fahrrad repariert.'],
    10: ['Wir haben ihn gar nicht gesehen!', 'Als wir die Karten kaufen wollten, war der Film schon ausverkauft.'],
    11: ['Wir sind ins Schwimmbad gegangen. Dort waren wir ungefähr zwei Stunden.'],
    12: ['Meine Mathehausaufgaben habe ich schon am Samstagabend gemacht.', 'Die Deutschhausaufgaben habe ich noch nicht gemacht.'],
    13: ['Bitte seid um Viertel vor neun dort.'],
    14: ['Wir treffen uns nicht am Bahnhof und auch nicht direkt am Museum, sondern vor dem Haupteingang unserer Schule.'],
    15: ['Von dort fahren wir mit der Straßenbahn zum Museum.'],
    16: ['Bitte vergesst außerdem euren Schülerausweis nicht.'],
    17: ['Unsere Schule bezahlt den Eintritt für alle Schülerinnen und Schüler.'],
    18: ['Wenn das Wetter schön ist, gehen wir in den Park neben dem Museum und machen dort ein Picknick.'],
    19: ['Am liebsten gehe ich mit meiner Kamera durch die Stadt oder in den Park.', 'Besonders gern mache ich Bilder, wenn die Sonne untergeht.'],
    20: ['Ich spiele Basketball in einem Sportverein.'],
    21: ['Jetzt spiele ich schon seit drei Jahren Klavier.'],
    22: ['Sie zeigt mir, wie man verschiedene Gerichte zubereitet.', 'Am liebsten mache ich Pizza oder Nudeln mit Tomatensoße.'],
    23: ['Zusammen mit anderen Jugendlichen helfe ich den Mitarbeitern.', 'Ich finde diese Arbeit wichtig, weil die Tiere unsere Hilfe brauchen.'],
    24: ['Oft sitze ich an meinem Schreibtisch und mache Bilder von Autos, Gebäuden oder Landschaften.'],
    25: ['Meine Cousine Sophie wohnt in Leipzig und hatte Geburtstag.'],
    26: ['Dort konnte ich eine neue Fahrkarte kaufen.', 'Als ich endlich meine Fahrkarte hatte, war mein Zug schon abgefahren.'],
    27: ['Der fuhr erst um halb zehn.'],
    28: ['„Nein, dieser Zug fährt direkt nach Leipzig. Du musst nicht umsteigen.“'],
    29: ['Das Restaurant war an diesem Samstag geschlossen.', '„Komm, wir gehen zu mir nach Hause und kochen zusammen!“'],
    30: ['Am Abend haben wir Brettspiele gespielt.'],
}

# Short spoken section instructions (step 1 of every part), taken from the spec's own part
# instructions. They do not contain titles, numbers, labels or solutions.
SPOKEN_INSTRUCTIONS = {
    1: 'Du hörst sechs kurze Gespräche aus dem Alltag. Wähle die richtige Antwort. Lies jetzt die Aufgaben.',
    2: 'Du hörst ein Gespräch zwischen Anna und Ben. Sind die Aussagen richtig oder falsch? Lies jetzt die Aufgaben.',
    3: 'Du hörst eine Lehrerin. Sie gibt Informationen über einen Schulausflug. Wähle die richtige Antwort. Lies jetzt die Aufgaben.',
    4: 'Du hörst sechs Jugendliche. Sie sprechen über ihre Freizeit. Welches Hobby passt zu welcher Person? Zwei Möglichkeiten bleiben übrig. Lies jetzt die Aufgaben.',
    5: 'Du hörst einen längeren Bericht von Nora. Sie erzählt von einem Samstag, an dem nicht alles nach Plan gelaufen ist. Lies die Fragen zuerst.',
}


# ---- Hörverstehen 002 · Arbeit, Geld und Einkaufen (A2) ----
VOICES_002 = {
    'Kundin': ('de-DE-KatjaNeural', '+0Hz'), 'Verkäufer': ('de-DE-ConradNeural', '+0Hz'),
    'Frau Berger': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'), 'Leon': ('de-DE-KillianNeural', '+0Hz'),
    'Frau': ('de-DE-KatjaNeural', '+0Hz'), 'Verkäuferin': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'),
    'Paul': ('de-DE-KillianNeural', '+0Hz'), 'Junge': ('de-DE-KillianNeural', '+0Hz'),
    'Sofia': ('de-DE-AmalaNeural', '+0Hz'), 'Herr Klein': ('de-DE-FlorianMultilingualNeural', '+0Hz'),
    'Mitarbeiterin': ('de-DE-AmalaNeural', '+0Hz'), 'Sara': ('de-DE-AmalaNeural', '+0Hz'),
    'Max': ('de-DE-KillianNeural', '+0Hz'), 'Herr Wolf': ('de-DE-ConradNeural', '+0Hz'),
    'Nele': ('de-DE-AmalaNeural', '+0Hz'), 'Yusuf': ('de-DE-KillianNeural', '+0Hz'),
    'Clara': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'), 'Ben': ('de-DE-FlorianMultilingualNeural', '+0Hz'),
    'Amira': ('de-DE-KatjaNeural', '+0Hz'), 'Felix': ('de-DE-ConradNeural', '+0Hz'),
    'Lina': ('de-DE-AmalaNeural', '+0Hz'),
}
EVIDENCE_002 = {
    1: ['Das war der alte Preis. Heute kostet er nur neununddreißig Euro neunzig.'],
    2: ['Am Montag habe ich leider bis ein Uhr Schule.', 'Lieber um vierzehn Uhr. Um vier habe ich Fußballtraining.'],
    3: ['Ich hätte gern ein Kilo Tomaten.', 'Äpfel habe ich noch zu Hause. Aber die Erdbeeren sehen toll aus. Eine Schale, bitte.'],
    4: ['Doch, die Farbe ist schön. Aber links höre ich nichts. Sie sind kaputt.'],
    5: ['Nein, tut mir leid. Das geht hier nicht.', 'Aber ich habe noch Bargeld. Hier sind fünf Euro.'],
    6: ['Die sind in der Sportabteilung, im zweiten Stock.'],
    7: ['Ich habe zwei Wochen bei Sport Huber gearbeitet, das ist das große Sportgeschäft in der Bahnhofstraße.'],
    8: ['Ich musste jeden Tag um halb neun da sein.'],
    9: ['Nein, an der Kasse durfte ich erst in der zweiten Woche arbeiten.', 'Am ersten Tag habe ich Schuhe ausgepackt und in die Regale gestellt.'],
    10: ['Sie wollte im Herbst einen Marathon laufen und brauchte neue Laufschuhe.', 'Ich habe ihr drei Modelle gezeigt.'],
    11: ['Nein, ein Schülerpraktikum ist nicht bezahlt.'],
    12: ['Aber die Chefin hat gefragt, ob ich in den Sommerferien als Aushilfe arbeiten möchte. Ich habe sofort ja gesagt.'],
    13: ['Unser Stand ist dieses Jahr nicht am Freitag geöffnet, wie letztes Jahr, sondern am Samstag.'],
    14: ['Neu sind dieses Jahr unsere Kalender mit Fotos von unserer Stadt.'],
    15: ['Die Kerzen kosten fünf Euro, ein Kalender kostet acht Euro.'],
    16: ['Wir treffen uns aber schon um zehn Uhr am Stand, weil wir zuerst alles aufbauen müssen.'],
    17: ['Bitte zieht euch warm an, denn wir stehen den ganzen Tag draußen.', 'Die Kasse und das Wechselgeld bringe ich mit.'],
    18: ['Die Hälfte vom Gewinn bekommt das Tierheim in unserer Stadt.'],
    19: ['Jeden Samstag arbeite ich im Café „Mokka“ am Marktplatz.', 'Ich bringe den Gästen Kaffee und Kuchen und räume die Tische ab.'],
    20: ['Dann bringe ich die Wochenzeitung und die Werbeprospekte vom Supermarkt in die Briefkästen in meiner Straße.'],
    21: ['Ich spiele mit den Kindern, lese ihnen eine Geschichte vor und bringe sie um acht Uhr ins Bett.'],
    22: ['Jetzt mache ich Fotos von meinen Sachen und stelle sie auf eine Verkaufsseite im Internet.'],
    23: ['Wir machen zusammen seine Mathehausaufgaben und üben für die nächste Klassenarbeit.'],
    24: ['Ich hole die Waren aus dem Lager und stelle sie in die Regale.'],
    25: ['Ich wollte unbedingt hingehen, aber eine Karte kostet fünfundsechzig Euro.'],
    26: ['Zum Glück hat mir mein großer Bruder Tobias geholfen.'],
    27: ['Da hatte ich ein Problem: Ich hatte kein Wechselgeld!'],
    28: ['Am Ende haben wir uns auf fünfzehn Euro geeinigt.'],
    29: ['Dort habe ich alle Bücher hineingestellt.'],
    30: ['Es waren genau zweiundsiebzig Euro!'],
}
SPOKEN_INSTRUCTIONS_002 = {
    1: 'Du hörst sechs kurze Gespräche. Es geht um Einkaufen und Arbeit. Wähle die richtige Antwort. Lies jetzt die Aufgaben.',
    2: 'Du hörst ein Gespräch zwischen Sara und Max. Max erzählt von seinem Praktikum. Sind die Aussagen richtig oder falsch? Lies jetzt die Aufgaben.',
    3: 'Du hörst Herrn Wolf. Er gibt Informationen über den Verkaufsstand der Schülerfirma auf dem Weihnachtsmarkt. Wähle die richtige Antwort. Lies jetzt die Aufgaben.',
    4: 'Du hörst sechs Jugendliche. Sie sprechen über ihre Nebenjobs. Welcher Job passt zu welcher Person? Zwei Möglichkeiten bleiben übrig. Lies jetzt die Aufgaben.',
    5: 'Du hörst einen längeren Bericht von Lina. Sie erzählt von ihrem ersten Flohmarkt. Lies die Fragen zuerst.',
}

# ---- Hörverstehen 003 · Reisen, Wohnen und Gesundheit (A2, un poco más difícil que 002) ----
VOICES_003 = {
    'Reisender': ('de-DE-ConradNeural', '+0Hz'), 'Mitarbeiterin': ('de-DE-AmalaNeural', '+0Hz'),
    'Arzthelferin': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'), 'Kerem': ('de-DE-KillianNeural', '+0Hz'),
    'Apothekerin': ('de-DE-KatjaNeural', '+0Hz'), 'Frau': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'),
    'Greta': ('de-DE-AmalaNeural', '+0Hz'), 'Mitarbeiter': ('de-DE-ConradNeural', '+0Hz'),
    'Nachbarin': ('de-DE-KatjaNeural', '+0Hz'), 'Herr Pohl': ('de-DE-FlorianMultilingualNeural', '+0Hz'),
    'Mutter': ('de-DE-KatjaNeural', '+0Hz'), 'Ida': ('de-DE-AmalaNeural', '+0Hz'),
    'Anton': ('de-DE-KillianNeural', '+0Hz'), 'Jule': ('de-DE-AmalaNeural', '+0Hz'),
    'Frau Vogt': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'),
    'Ronja': ('de-DE-AmalaNeural', '+0Hz'), 'Henrik': ('de-DE-KillianNeural', '+0Hz'),
    'Smilla': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'), 'Oskar': ('de-DE-ConradNeural', '+0Hz'),
    'Frieda': ('de-DE-KatjaNeural', '+0Hz'), 'Matteo': ('de-DE-FlorianMultilingualNeural', '+0Hz'),
    'Valentin': ('de-DE-KillianNeural', '+0Hz'),
}
EVIDENCE_003 = {
    1: ['Entschuldigung, fährt der Zug nach Köln um neun Uhr fünfzehn von Gleis vier?', 'Er hat heute zehn Minuten Verspätung.'],
    2: ['Am Donnerstagnachmittag ist die Praxis geschlossen. Aber am Freitag um Viertel nach drei ist noch ein Termin frei.', 'Das passt sehr gut.'],
    3: ['Tee mit Honig trinke ich schon den ganzen Tag.', 'Gut, dann nehme ich nur die Lutschtabletten.'],
    4: ['Das Frühstück ist schon dabei.', 'Ja, das ist kostenlos.', 'Das kostet zwei Euro extra.'],
    5: ['Jetzt ziehen wir zwei Wochen später um, am fünfzehnten März.'],
    6: ['Der Bus fährt heute nicht.', 'Heute geht das leider nicht.', 'Dann gehe ich mit Lea zu Fuß.'],
    7: ['Sie ist zwar nicht größer als die alte, aber sie hat einen Balkon und ist viel heller.'],
    8: ['Früher habe ich mit dem Bus vierzig Minuten zur Schule gebraucht. Jetzt fahre ich mit dem Fahrrad und bin in zehn Minuten da.'],
    9: ['Ich teile mein Zimmer immer noch mit meiner Schwester.'],
    10: ['Zuerst wollten wir eine Umzugsfirma nehmen, aber das war uns zu teuer.'],
    11: ['Mein Onkel hat bei einem Nachbarn geklingelt.', 'Der Nachbar war sehr stark, und zusammen haben sie die Maschine dann nach oben getragen.'],
    12: ['Aber nicht am Abend, sondern schon am Nachmittag.'],
    13: ['Wir treffen uns nicht wie letztes Mal vor der Schule, sondern direkt am Hauptbahnhof.', 'Bitte seid um sieben Uhr fünfzehn am Gleis.'],
    14: ['Bettwäsche bekommt ihr in der Jugendherberge, aber Handtücher müsst ihr selbst mitbringen.'],
    15: ['Deshalb besuchen wir am Mittwoch das Planetarium.'],
    16: ['Die Fahrt kostet zweihundertvierzig Euro.', 'Hundert Euro haben eure Eltern schon im Januar bezahlt.', 'Den Rest überweisen sie bitte bis Ende März.'],
    17: ['Ganz wichtig: Jeder bringt seine Krankenversicherungskarte mit.'],
    18: ['Wenn es regnet, gehen wir aber alle zusammen ins Schwimmbad.'],
    19: ['Deshalb habe ich letztes Jahr aufgehört.', 'Jetzt gehe ich zweimal pro Woche in eine Tanzschule.'],
    20: ['Jetzt nehme ich nicht mehr den Bus, sondern fahre jeden Tag mit dem Rad zur Schule.'],
    21: ['Jetzt mache ich jeden Abend zwanzig Minuten Yoga in meinem Zimmer.'],
    22: ['Jeden Morgen vor der Schule gehe ich eine halbe Stunde mit ihm in den Park, und abends noch einmal.'],
    23: ['Jetzt koche ich jeden Sonntag mit meinem Vater für die ganze Woche: Gemüsesuppe, Reis mit Hähnchen oder Nudelsalat.'],
    24: ['Jetzt habe ich eine Regel: Um halb zehn lege ich mein Handy in die Küche, und um zehn Uhr mache ich das Licht aus.'],
    25: ['Ein Flug war sogar billiger als der Zug, aber wir wollten umweltfreundlich reisen.'],
    26: ['Deshalb haben wir unseren Anschlusszug nach Wien verpasst.'],
    27: ['„Ihre Reservierung ist für nächste Woche, nicht für diese Woche!“'],
    28: ['Aber am besten hat mir ein Abend im Park gefallen.', 'Dort hat eine Band ein Konzert gegeben, und alle Leute haben getanzt.'],
    29: ['Für Essen und Eintritt hatten wir zusammen dreihundert Euro dabei.', 'Als wir wieder zu Hause waren, hatten wir davon noch vierzig Euro übrig.'],
    30: ['Bei der nächsten Reise kontrolliere ich jede Buchung ganz genau, am besten zweimal.'],
}
SPOKEN_INSTRUCTIONS_003 = {
    1: 'Du hörst sechs kurze Gespräche. Es geht um Reisen, Wohnen und Gesundheit. Achtung: Manchmal ändert sich ein Plan. Wähle die richtige Antwort. Lies jetzt die Aufgaben.',
    2: 'Du hörst ein Gespräch zwischen Anton und Jule. Jule erzählt von der neuen Wohnung ihrer Familie. Sind die Aussagen richtig oder falsch? Lies jetzt die Aufgaben.',
    3: 'Du hörst Frau Vogt. Sie gibt ihrer Klasse Informationen über die Klassenfahrt nach Hamburg. Wähle die richtige Antwort. Lies jetzt die Aufgaben.',
    4: 'Du hörst sechs Jugendliche. Sie erzählen, was sie für ihre Gesundheit tun. Was passt zu welcher Person? Zwei Möglichkeiten bleiben übrig. Lies jetzt die Aufgaben.',
    5: 'Du hörst einen längeren Bericht von Valentin. Er erzählt von einer Reise nach Wien. Lies die Fragen zuerst.',
}

# ---- Hörverstehen 004 · Freizeit, Essen und Feste (A2) · 15 kurze Texte, jeder unter einer Minute ----
VOICES_004 = {
    'Kellnerin': ('de-DE-KatjaNeural', '+0Hz'), 'Mia': ('de-DE-AmalaNeural', '+0Hz'),
    'Jonas': ('de-DE-KillianNeural', '+0Hz'), 'Sprecherin': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'),
    'Sara': ('de-DE-AmalaNeural', '+0Hz'), 'Ben': ('de-DE-KillianNeural', '+0Hz'),
    'Trainer': ('de-DE-ConradNeural', '+0Hz'), 'Tim': ('de-DE-KillianNeural', '+0Hz'),
    'Mutter': ('de-DE-KatjaNeural', '+0Hz'), 'Emma': ('de-DE-AmalaNeural', '+0Hz'),
    'Verkäufer': ('de-DE-ConradNeural', '+0Hz'), 'Moderatorin': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'),
    'Kellner': ('de-DE-ConradNeural', '+0Hz'), 'Paul': ('de-DE-KillianNeural', '+0Hz'),
    'Bademeister': ('de-DE-FlorianMultilingualNeural', '+0Hz'), 'Max': ('de-DE-KillianNeural', '+0Hz'),
    'Lea': ('de-DE-SeraphinaMultilingualNeural', '+0Hz'), 'Nora': ('de-DE-AmalaNeural', '+0Hz'),
    'Felix': ('de-DE-KillianNeural', '+0Hz'), 'Herr Braun': ('de-DE-FlorianMultilingualNeural', '+0Hz'),
    'Herr Krämer': ('de-DE-ConradNeural', '+0Hz'), 'Selin': ('de-DE-AmalaNeural', '+0Hz'),
    'Hanna': ('de-DE-AmalaNeural', '+0Hz'),
}
EVIDENCE_004 = {
    1: ['Tut mir leid, die heiße Schokolade ist heute aus.', 'Hm, dann nehme ich einen Tee mit Zitrone.'],
    2: ['Der Tee kostet zwei Euro fünfzig, der Kuchen drei Euro. Das macht fünf Euro fünfzig.'],
    3: ['Eigentlich wollte ich am Freitag feiern, aber am Freitag habe ich noch Basketballtraining.', 'Also: Samstag ab sieben Uhr bei mir zu Hause.'],
    4: ['Du musst nichts kaufen, es gibt genug Getränke und Pizza.'],
    5: ['Liebe Kundinnen und Kunden, unser Supermarkt ist heute nur bis achtzehn Uhr geöffnet.'],
    6: ['In der Obstabteilung gibt es heute ein Sonderangebot: Ein Kilo Orangen kostet nur einen Euro neunundneunzig.'],
    7: ['Aber im Odeon läuft ein Krimi.', 'Ein Krimi? Hm, okay.'],
    8: ['Lieber an der Bushaltestelle am Rathaus.', 'Okay, um halb sechs an der Bushaltestelle.'],
    9: ['Danach essen wir Pizza. Die bezahlt der Verein.'],
    10: ['In der zweiten Woche trainieren wir wieder, aber nicht am Dienstag, sondern am Mittwoch, von zehn bis zwölf Uhr.'],
    11: ['Oh, wir haben nur noch ein Ei.', 'Der verkauft auch Eier.'],
    12: ['Ich gebe dir fünf Euro. Nimm sie aus meinem Geldbeutel.'],
    13: ['Ich wollte eigentlich zwei kleine, aber ich habe nur zehn Euro. Dann nehme ich nur eine kleine.'],
    14: ['Und weil bald Weihnachten ist, bekommst du noch einen Lebkuchen dazu.'],
    15: ['Achtung: Die Eisbahn ist dieses Jahr nicht im Park, sondern auf dem Marktplatz.'],
    16: ['Der Eintritt ist frei.'],
    17: ['Das Schnitzel ist leider aus.', 'Dann nehme ich die Gemüsepfanne.'],
    18: ['Aber ohne Zwiebeln, bitte.'],
    19: ['Das Kinderbecken und die Sauna bleiben bis einundzwanzig Uhr geöffnet.'],
    20: ['Dort trainiert dann der Schwimmverein.'],
    21: ['Komm doch zu uns!', 'Das klingt toll! Ich komme gern.'],
    22: ['Gut, dann mache ich einen Obstsalat.'],
    23: ['Wie wäre es mit Karten fürs Theater?', 'Das geht! Dann kaufen wir die Karten.'],
    24: ['Wir haben zusammen nur dreißig Euro.', 'Zwei Karten kosten achtundzwanzig Euro: eine für Mama und eine für mich. Das geht!'],
    25: ['Der Bus fährt um sieben Uhr dreißig vor der Schule ab. Seid bitte zehn Minuten früher da.'],
    26: ['Das Mittagessen in der Skihütte ist schon bezahlt. Ihr braucht dafür kein Geld.'],
    27: ['Wir wollten zuerst Waffeln machen, aber die macht schon die Klasse sieben b. Jetzt verkaufen wir Obstspieße und Kakao.'],
    28: ['Letztes Jahr haben wir das Geld dem Tierheim gegeben. Dieses Jahr sparen wir für unseren Ausflug in den Kletterpark im Sommer.'],
    29: ['An Weihnachten bin ich oft ein bisschen traurig, weil meine Oma dann nicht da ist.', 'Aber an Ostern kommt sie immer zu uns.'],
    30: ['Meine Mutter kocht meistens Lamm mit Kartoffeln, und meine Oma backt einen Kuchen nach einem spanischen Rezept.'],
}
SPOKEN_INSTRUCTIONS_004 = {
    1: 'Du hörst ein Gespräch in einem Café. Lies jetzt die Aufgaben.',
    2: 'Du hörst eine Nachricht auf einer Mailbox. Lies jetzt die Aufgaben.',
    3: 'Du hörst eine Durchsage im Supermarkt. Lies jetzt die Aufgaben.',
    4: 'Du hörst ein Gespräch zwischen Sara und Ben. Lies jetzt die Aufgaben.',
    5: 'Du hörst einen Trainer. Er spricht über die Weihnachtsferien. Lies jetzt die Aufgaben.',
    6: 'Du hörst ein Gespräch zwischen Tim und seiner Mutter. Lies jetzt die Aufgaben.',
    7: 'Du hörst ein Gespräch auf dem Weihnachtsmarkt. Lies jetzt die Aufgaben.',
    8: 'Du hörst Tipps fürs Wochenende im Radio. Lies jetzt die Aufgaben.',
    9: 'Du hörst ein Gespräch im Restaurant. Lies jetzt die Aufgaben.',
    10: 'Du hörst eine Durchsage im Schwimmbad. Lies jetzt die Aufgaben.',
    11: 'Du hörst ein Gespräch zwischen Max und Lea. Lies jetzt die Aufgaben.',
    12: 'Du hörst ein Gespräch zwischen Nora und ihrem Bruder Felix. Lies jetzt die Aufgaben.',
    13: 'Du hörst einen Lehrer. Er spricht über den Skitag. Lies jetzt die Aufgaben.',
    14: 'Du hörst ein Gespräch über ein Schulfest. Lies jetzt die Aufgaben.',
    15: 'Du hörst Hanna. Sie erzählt von ihrem Lieblingsfest. Lies jetzt die Aufgaben.',
}

EXAMS = {
    '001': dict(voices=VOICES, evidence=EVIDENCE, spoken=SPOKEN_INSTRUCTIONS, meta={
        'id': 'horen-001', 'version': '1.0.0', 'title': 'Hörverstehen 001', 'subtitle': 'Prüfungssimulation · A1+/A2',
        'disclaimer': 'Übung im Stil des DSD I, an A1–A2 angepasst. Kein offizieller DSD-Test, keine Zertifizierung.'}),
    '002': dict(voices=VOICES_002, evidence=EVIDENCE_002, spoken=SPOKEN_INSTRUCTIONS_002, meta={
        'id': 'horen-002', 'version': '1.0.0', 'title': 'Hörverstehen 002', 'subtitle': 'Prüfungssimulation · A2 · Arbeit, Geld und Einkaufen',
        'disclaimer': 'Übung im Stil der Prüfungen A2, von Deutschtrainer geschrieben. Kein offizieller Test, keine Zertifizierung.'}),
    '003': dict(voices=VOICES_003, evidence=EVIDENCE_003, spoken=SPOKEN_INSTRUCTIONS_003, meta={
        'id': 'horen-003', 'version': '1.0.0', 'title': 'Hörverstehen 003', 'subtitle': 'Prüfungssimulation · A2 · Reisen, Wohnen und Gesundheit',
        'disclaimer': 'Übung im Stil der Prüfungen A2, von Deutschtrainer geschrieben. Kein offizieller Test, keine Zertifizierung.'}),
    # 004: fifteen Teile, one short track each (every track under one minute), two Aufgaben per Teil.
    '004': dict(voices=VOICES_004, evidence=EVIDENCE_004, spoken=SPOKEN_INSTRUCTIONS_004, parts=15, long=None, meta={
        'id': 'horen-004', 'version': '1.0.0', 'title': 'Hörverstehen 004', 'subtitle': 'Prüfungssimulation · A2 · Freizeit, Essen und Feste · 15 kurze Texte',
        'disclaimer': 'Übung im Stil der Prüfungen A2, von Deutschtrainer geschrieben. Kein offizieller Test, keine Zertifizierung.'}),
}
EXAM = sys.argv[1] if len(sys.argv) > 1 else '001'
if EXAM not in EXAMS: sys.exit(f'unknown exam {EXAM!r}; expected one of {sorted(EXAMS)}')
SPEC = ROOT / 'server' / 'horen' / f'spec-{EXAM}.md'
OUT = ROOT / 'server' / 'horen' / f'content-{EXAM}.ts'
VOICES, EVIDENCE, SPOKEN_INSTRUCTIONS = EXAMS[EXAM]['voices'], EXAMS[EXAM]['evidence'], EXAMS[EXAM]['spoken']
# Number of Teile (one audio track each) and the audio block that runs to the end of the section (001–003: the long report, AUDIO 5).
COUNT, LONG = EXAMS[EXAM].get('parts', 5), EXAMS[EXAM].get('long', 5)


def fail(msg):
    print('ERROR:', msg, file=sys.stderr)
    sys.exit(1)


def main():
    raw = SPEC.read_bytes()
    src = raw.decode('utf-8').replace('\r\n', '\n')
    qpart, rest = src.split('# AUDIO-TRANSKRIPTE')
    audio_part, key_part = rest.split('# LÖSUNGSSCHLÜSSEL')
    general = [l.strip() for l in re.search(r'### Allgemeine Anweisungen\n(.*?)---', qpart, re.S)[1].splitlines() if l.strip()]

    parts = []
    for m in re.finditer(r'^# TEIL (\d+) — (.+?)\n(.*?)(?=^# TEIL |\Z)', qpart, re.S | re.M):
        n, title, body = int(m[1]), m[2].strip(), m[3]
        head = body.split('### Aufgabe')[0]
        meta = re.search(r'\*\*Aufgaben (\d+)–(\d+) · (\d+) Minuten\*\*', head)
        if not meta: fail(f'Teil {n}: missing Aufgaben/Minuten line')
        instruction = [l.strip() for l in head.splitlines() if l.strip() and not l.startswith('**') and not l.startswith('---') and not re.match(r'^[A-H]\) ', l)]
        bank = [{'id': k, 'text': t.strip()} for k, t in re.findall(r'^([A-H])\) (.+)$', head, re.M)]
        questions = []
        for qm in re.finditer(r'### Aufgabe (\d+)\n(.*?)(?=### Aufgabe|\Z)', body, re.S):
            num, b = int(qm[1]), qm[2].replace('---', '').strip()
            prompt = b.splitlines()[0].strip().strip('*').strip()
            opts = re.findall(r'^([ABC])\) (.+)$', b, re.M)
            if opts:
                questions.append({'id': f'q{num}', 'number': num, 'type': 'choice', 'prompt': prompt, 'options': [{'id': k, 'text': t.strip()} for k, t in opts]})
            elif '- Richtig' in b and '- Falsch' in b:
                questions.append({'id': f'q{num}', 'number': num, 'type': 'truefalse', 'prompt': prompt, 'options': [{'id': 'Richtig', 'text': 'Richtig'}, {'id': 'Falsch', 'text': 'Falsch'}]})
            elif bank:
                questions.append({'id': f'q{num}', 'number': num, 'type': 'matching', 'prompt': prompt, 'options': bank})
            else:
                fail(f'Aufgabe {num}: unknown type')
        if [q['number'] for q in questions] != list(range(int(meta[1]), int(meta[2]) + 1)): fail(f'Teil {n}: numbering')
        part = {'id': f'teil{n}', 'n': n, 'title': title, 'minutes': int(meta[3]), 'instruction': instruction, 'audioId': f'a{n}', 'questions': questions}
        if bank: part['bank'] = bank
        parts.append(part)

    scripts = {}
    for m in re.finditer(r'^## AUDIO (\d+) — (.+?)\n(.*?)(?=^## AUDIO |\Z)', audio_part, re.S | re.M):
        n, body = int(m[1]), m[3]
        body = body.split('\n---')[0] if n == LONG else re.split(r'\n---\s*\n', body)[0]
        segments, label, turns, who = [], None, [], None
        def flush():
            if turns: segments.append({'label': label, 'turns': list(turns)})
        for line in body.splitlines():
            l = line.strip()
            if not l: continue
            if l.startswith('### '):
                flush(); turns.clear(); label = l[4:].strip(); who = None
                pm = re.match(r'Person \d+ — (\w+)', label)
                if pm: who = pm[1]
                continue
            sm = re.match(r'^\*\*(.+?):\*\*\s*(.*)$', l)
            if sm:
                who = sm[1]
                if sm[2]: turns.append({'speaker': who, 'text': sm[2]})
            else:
                if who is None: fail(f'Audio {n}: text without speaker: {l[:40]}')
                turns.append({'speaker': who, 'text': l})
        flush()
        for s in segments:
            for t in s['turns']:
                if t['speaker'] not in VOICES: fail(f'No voice for {t["speaker"]}')
                if re.search(r'\*\*|^#|Aufgabe|Lösung', t['text']): fail(f'Non-spoken markup in audio {n}: {t["text"][:40]}')
                t['voice'], t['pitch'] = VOICES[t['speaker']]
        # Dialogue: neighbouring turns must have different voices (so students can tell them apart).
        for s in segments:
            for a, b in zip(s['turns'], s['turns'][1:]):
                if a['speaker'] != b['speaker'] and a['voice'] == b['voice']: fail(f'Audio {n}: {a["speaker"]}/{b["speaker"]} share a voice')
        scripts[f'a{n}'] = segments
    if len(parts) != COUNT: fail(f'expected {COUNT} Teile, found {len(parts)}')
    if sorted(scripts) != sorted(f'a{i}' for i in range(1, COUNT + 1)): fail(f'expected {COUNT} audio blocks')

    key = {int(a): b for a, b in re.findall(r'^\| (\d+) \| (\w+) \|$', key_part, re.M)}
    if sorted(key) != list(range(1, 31)): fail('answer key must list 1–30')
    answers, evidence = {}, {}
    for p in parts:
        flat = ' '.join(t['text'] for s in scripts[p['audioId']] for t in s['turns'])
        for q in p['questions']:
            k = key[q['number']]
            if k not in [o['id'] for o in q['options']]: fail(f'Key {q["number"]}={k} not an option')
            answers[q['id']] = k
            for e in EVIDENCE[q['number']]:
                if e not in flat: fail(f'Evidence for {q["number"]} not in {p["audioId"]}: {e}')
            evidence[q['id']] = EVIDENCE[q['number']]
    matching = [answers[q['id']] for p in parts for q in p['questions'] if q['type'] == 'matching']
    if len(set(matching)) != len(matching): fail('matching keys must be distinct')

    budget = [{'id': p['id'], 'minutes': p['minutes']} for p in parts] + [{'id': 'review', 'minutes': 3}]
    if sum(b['minutes'] for b in budget) != 60: fail('timing must total 60 minutes')

    exam = {
        **EXAMS[EXAM]['meta'],
        'general': general, 'reviewMinutes': 3, 'maxPoints': len(answers), 'parts': parts,
    }
    secret = {'answers': answers, 'evidence': evidence, 'scripts': scripts, 'spokenInstructions': {f'i{n}': t for n, t in SPOKEN_INSTRUCTIONS.items()}}
    digest = hashlib.sha256(raw).hexdigest()
    ts = (f'// GENERATED by scripts/horen-build-content.py from server/horen/spec-{EXAM}.md — do not edit by hand.\n'
          '// SERVER ONLY: answer keys and transcripts. Never import from src/ (browser bundle).\n'
          "import type { HorenExam, HorenSecret } from '../../shared/horen.ts';\n"
          f"export const HOREN_SPEC_SHA256 = '{digest}';\n"
          f'export const HOREN_EXAM: HorenExam = {json.dumps(exam, ensure_ascii=False, indent=1)};\n'
          f'export const HOREN_SECRET: HorenSecret = {json.dumps(secret, ensure_ascii=False, indent=1)};\n')
    OUT.write_text(ts, encoding='utf-8', newline='\n')
    print(f'parts={len(parts)} questions={len(answers)} audios={len(scripts)} turns={sum(len(s["turns"]) for v in scripts.values() for s in v)} spec={digest[:12]}')


if __name__ == '__main__':
    main()
