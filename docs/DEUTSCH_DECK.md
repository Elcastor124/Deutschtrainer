# Deutsch Deck

Póker alemán con preguntas de gramática, inspirado en los juegos de cartas «roguelike». Vive en **`/deck`**: es una página
aparte de la app de React (un solo HTML con todo dentro), enlazada desde `/juegos`.

## Cómo se juega

1. **Apuesta y elige pregunta.** Leicht deja jugar hasta 3 cartas y paga ×1,5; Mittel 4 y ×2; Schwer 5 y ×3.
2. **Responde antes de que arda la mecha.** Si aciertas rápido conservas todas las cartas; si fallas o se acaba el tiempo,
   solo juegas 1 carta y pierdes lo apostado.
3. **Juega tu mano de póker** (baraja alemana: Eichel, Laub, Herz, Schellen). Puntos × mult suman a la ronda.
4. **Ronda superada** si llegas al objetivo antes de quedarte sin manos (4 manos, 3 descartes). Objetivo: 200, 350, 550,
   900, 1.500… (×1,65). Al ganar cobras fichas: 20 + 10 por mano sin usar + 1 de interés por cada 25 ahorradas (máx. 5).
   Se empieza con el Klaus **Original** (+4 de mult).
5. **Klaus-Laden**, la tienda del casino que regenta el **Barkeeper Klaus** (habla en alemán con traducción): 2 Klaus,
   2 cartas (Lernkarte para subir de nivel cualquiera de las 9 jugadas, o +1 mano / +1 descarte para la ronda siguiente)
   y, en sala de clase, 1 carta de interacción. Una oferta sale en **Happy Hour** (−30 %). «Otras ofertas»: 5, 8, 11…
   Cada objeto tiene su icono. Caben 5 Klaus; con la fila llena, el nuevo sustituye a otro y te devuelven la mitad.
   «Tus jugadas» (tienda o menú) enseña el nivel, los puntos y el mult de cada jugada.
6. **Partida** = suma de los puntos de todas las rondas. Si no llegas al objetivo, la partida termina y empiezas otra.
7. **Prüfung** (ronda jefe) cada 3 rondas, con una regla que rota: solo preguntas Schwer · la mecha arde casi el doble
   de rápido · sin descartes. Aprobarla paga 15 fichas más.

Las fichas son lo que hace que arriesgar con las preguntas difíciles tenga sentido: más fichas, mejores Klaus en la tienda.

## Los 56 Klaus

Todas las skins de Deutschtrainer son comodines (`games/deck/jokers.js`: solo reglas, sin DOM; `klaus.js` las anima).
Precio por rareza: común 20, rara 35, épica 50, legendaria 70, mítica 95; en la tienda salen más los comunes.
Los 12 primeros tienen animación propia; los otros 44, una animación común (salto del Klaus y rótulo en cada carta).
Efectos especiales fuera de la puntuación: Winter/Winterschal congelan la mecha, Detective tacha una respuesta falsa,
Oktoberfest devuelve media apuesta al fallar, **Null** deja jugar 2 cartas si fallas, **Engel** convierte un fallo por
ronda en acierto (enseñando la respuesta buena), **Bescherung** da 15 fichas al superar cada ronda, **Krampus** cobra
6 fichas por mano a cambio de +8 de mult.

## Interacción en la sala

- **Cartas de interacción** (una por visita a la tienda, la regula el barman): Zeitbombe (la siguiente mecha del rival
  arde casi el doble de rápido), Taschendieb (le quitas hasta 20 fichas, te llevas 15), Nebel (sus respuestas salen
  tapadas 3 s), Geschenk (+25 fichas al último del ranking) y Schutzschild (para ti: bloquea el próximo ataque).
  Las de ataque van al jugador que tienes **justo delante** en el ranking: frenan al que se escapa, sea cual sea el
  tamaño de la clase. Servidor: una carta cada 8 s por jugador y 6 como mucho en el buzón de cada uno.
- **Objetivo común de la clase**: todos los puntos que suma la clase llenan una barra (1.200 × jugadores, mínimo 2).
  Cada vez que se llena, **todos** cobran 15 fichas. El proyector enseña la barra y el historial de cartas.

## Sala de clase

- El profe abre `/deck` → **Crear sala de clase** → elige temas y duración → se abre la **pantalla para el proyector**
  (código de 4 letras, reloj y ranking en directo). La clave de la sala queda en ese navegador (`localStorage`).
- Los alumnos abren `/deck` → **Entrar en una sala** → código y nombre. Esperan hasta que el profe da la salida.
- Todos juegan con la **misma semilla**: mismas cartas y mismas preguntas en el mismo orden (cada partida nueva, otra
  semilla igual para todos). Gana la **mejor partida** de cada alumno; el ranking muestra ronda alcanzada y % de aciertos.
- Botones del profe: dar la salida, +3 min, terminar ya, otra partida (misma sala, marcadores a cero).
- Al terminar, el proyector enseña el podio y **«Lo que más ha costado»**: % de aciertos de toda la clase por tema.
- Crea la sala en el ordenador que vas a proyectar: la clave para dar la salida se queda en ese navegador.
- Si un alumno recarga la página, vuelve a su sala (su mejor partida está en el servidor).
- `/deck?sala=CODE` rellena el código; `/deck?pantalla=CODE` abre la pantalla del proyector.

Servidor: `server/deck.ts` (`/api/deck/room…`), guardado en `DATA_DIR/deck.json`, salas de 12 h, 60 alumnos por sala,
límites por IP para crear y entrar, nombres limpios y valores acotados. **Las puntuaciones las calcula el navegador**: es
un juego de clase, no un examen; un alumno con conocimientos técnicos podría inflar su marcador.

## Preguntas

`npm run deck` (y `npm run build`) genera `public/deck/index.html` con `scripts/build-deck.mjs`. El Deck usa **el banco
común** (`server/bank`), el mismo de la práctica, BlackCard y Wort-Jenga, y **los mismos temas** (15, sin la lectura,
en las cuatro categorías del selector de la web: Verben · Kasus · Satzbau · Wortschatz). Al crear una partida o una sala
se eligen por categoría o uno a uno, y cada tema enseña cuántas preguntas tiene en el juego de cada dificultad
(Leicht · Mittel · Schwer).

**Lo nuevo del banco entra solo.** Un ejercicio nuevo en `server/bank` o un tema nuevo (en `shared/rules.ts` y su
categoría en `src/components/topic-groups.ts`) aparece en el Deck y en sus salas sin tocar el juego: la bolsa, los temas
del selector y los que acepta el servidor salen del banco. Basta con `npm run deck` (lo hace `npm run build` al
desplegar). Si alguien cambia el banco y no regenera la página, falla un test de `tests/deck.test.ts`.

Cada billete saca preguntas de su dificultad dentro de los temas elegidos; si de un tema no hay de ese nivel (Satzbau,
por ejemplo, solo tiene Schwer), se completa con el nivel vecino de esos mismos temas, nunca con otros temas.

- Por dificultad: easy → Leicht, medium → Mittel, hard/special → Schwer. Las de dos opciones, solo en Leicht.
- Lo que no es opción múltiple se convierte (`scripts/deck-convert.mjs`), porque en el juego se contesta con botones:
  - **Huecos (uno o dos):** las opciones falsas salen de la misma familia que la respuesta. Artículos con artículos,
    posesivos con la misma base, preposiciones, pronombres, partículas de los separables, números y colores. En los
    verbos, otras personas del mismo verbo, imperativos reales o errores típicos del Partizip II (geessen, gegangt…).
  - **Respuestas escritas:** las palabras se convierten con otras de la misma clase, y en los sustantivos del mismo
    género. Las frases (unir con weil, obwohl…) llevan como falsas errores típicos de orden.
  - **Parejas:** salen hasta tres preguntas «¿Qué significa…?» por juego de parejas.
  - **Construir y ordenar frase, y Fehlerjagd:** pasan a Schwer.
- Nunca es falsa una opción que el banco da por buena, y las preguntas repetidas (mismo enunciado y opciones) salen una
  vez.
- **Dos respuestas buenas:** en «Sie ___ am Montag. (kaufen)» valen «kauft» (ella) y «kaufen» (ellos, usted).
  `server/bank/ambig.ts` las detecta al cargar el banco (Sie a principio de frase, o sie en minúscula junto al hueco)
  y acepta las dos en todos los juegos. En el Deck las dos opciones cuentan como acierto y la solución las enseña.
- Komparativ y Superlativ (Lektion 9) están en el banco común (`server/bank/komparativ.ts`, 128 preguntas, escritas a
  mano y generadas desde una tabla de 28 adjetivos).

Código del juego: `games/deck/` (core = física, partículas, sonido y CRT · cards = baraja y jugadas · klaus = los 12
Klaus · net = inicio, salas y proyector · flow = la partida). Pruebas en navegador (con el servidor de desarrollo en marcha):

- `BASE=http://localhost:5183 node scripts/deck-room-check.mjs`: una sala completa (profe + 2 alumnos, uno en móvil),
  misma baraja para todos, ranking, fin, «Otra partida» y recarga.
- `BASE=http://localhost:5183 node scripts/deck-bot.mjs`: barrido contra bloqueos (una muestra de Klaus acertando y
  fallando —`DECK_BOT_KLAUS=all` para los 56—, mecha agotada, Prüfungen, tienda con la fila llena).
- `BASE=http://localhost:5183 node scripts/deck-shots.mjs [--only d|m] [--home]`: capturas de cada pantalla (inicio,
  reglas, mesa, pregunta, mano, puntuación, premio, tienda, jugadas y derrota) en escritorio y móvil, en `shots/deck-look`.
  Las capturas sin pantalla van con retraso: para ver un rótulo que dura un segundo, mejor comprobar el DOM.
- `node scripts/deck-sim.mjs [partidas]`: simulador de equilibrio con tres perfiles de alumno (flojo, medio, bueno) y las
  mismas reglas de los Klaus. Da la ronda que alcanza cada perfil, los minutos por partida y qué Klaus se salen.
  Ajuste del 18-12-2026: mediana de ronda 6 / 6 / 7 y puntos 6.100 / 8.500 / 13.000 (flojo / medio / bueno), partidas de
  unos 9–10 min. Antes del ajuste, la mitad de los alumnos medios perdía en la ronda 1.

Los grandes momentos (rótulos «Runde N», la jugada cantada, «Gut! / Stark! / Wahnsinn!», «Ziel!», la cuenta del bar al
ganar, el resumen al perder, los avisos de ataques en el proyector) no esperan a nada: van a la vez que la partida, así
que no alargan las manos. Con «Efectos: no» (o `prefers-reduced-motion`) desaparecen y el juego sigue igual. Los dibujos
de la tienda y del Barkeeper son de neón, solo trazo y con halo (filtro `#neon` del SVG de `index.html`), como la firma de
Klaus; nada de dibujos rellenos.

Antes de una clase, no subas cambios: un despliegue reinicia el servidor (las salas se guardan en disco, pero mejor no).
