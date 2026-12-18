# Deutsch Deck

Póker alemán con preguntas de gramática, inspirado en los juegos de cartas «roguelike». Vive en **`/deck`**: es una página
aparte de la app de React (un solo HTML con todo dentro), enlazada desde `/juegos`.

## Cómo se juega

1. **Apuesta y elige pregunta.** Leicht deja jugar hasta 3 cartas y paga ×1,5; Mittel 4 y ×2; Schwer 5 y ×3.
2. **Responde antes de que arda la mecha.** Si aciertas rápido conservas todas las cartas; si fallas o se acaba el tiempo,
   solo juegas 1 carta y pierdes lo apostado.
3. **Juega tu mano de póker** (baraja alemana: Eichel, Laub, Herz, Schellen). Puntos × mult suman a la ronda.
4. **Ronda superada** si llegas al objetivo antes de quedarte sin manos (4 manos, 3 descartes). Objetivo: 250, 350, 500,
   700, 950… (×1,4). Al ganar cobras fichas: 20 + 10 por mano sin usar + 1 de interés por cada 25 ahorradas (máx. 5).
5. **Tienda (Klaus-Laden):** 2 Klaus con poderes (25–110 fichas según rareza), 1 Lernkarte (sube de nivel una jugada:
   +puntos y +mult) y 1 bonus (+1 mano o +1 descarte para la ronda siguiente). «Otras ofertas» cuesta 6, 10, 14…
   Caben 5 Klaus; con la fila llena, el nuevo sustituye a otro y te devuelven la mitad.
6. **Partida** = suma de los puntos de todas las rondas. Si no llegas al objetivo, la partida termina y empiezas otra.
7. **Prüfung** (ronda jefe) cada 3 rondas, con una regla que rota: solo preguntas Schwer · la mecha arde casi el doble
   de rápido · sin descartes. Aprobarla paga 15 fichas más.

Las fichas son lo que hace que arriesgar con las preguntas difíciles tenga sentido: más fichas, mejores Klaus en la tienda.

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

`npm run deck` (y `npm run build`) genera `public/deck/index.html` con `scripts/build-deck.mjs`:

- Opción múltiple del banco de la web (`server/bank`), sin las de comprensión lectora: easy → Leicht, medium → Mittel,
  hard/special → Schwer. Las de dos opciones solo en Leicht.
- Schwer se completa con «Fehlerjagd» (¿qué palabra está mal?) y «ordena la frase» convertidas a opción múltiple con
  errores típicos (verbo en 2.ª posición en la subordinada, sujeto antes del verbo tras la subordinada…).
- Preguntas propias del juego en `games/deck/extra-questions.mjs` (Komparativ y Superlativ, Lektion 9).
- 11 temas para elegir; si un tema no tiene bastantes preguntas de un nivel, se completa con el nivel vecino.

Código del juego: `games/deck/` (core = física, partículas, sonido y CRT · cards = baraja y jugadas · klaus = los 12
Klaus · net = inicio, salas y proyector · flow = la partida). Pruebas en navegador (con el servidor de desarrollo en marcha):

- `BASE=http://localhost:5183 node scripts/deck-room-check.mjs`: una sala completa (profe + 2 alumnos, uno en móvil),
  misma baraja para todos, ranking, fin, «Otra partida» y recarga.
- `BASE=http://localhost:5183 node scripts/deck-bot.mjs`: barrido contra bloqueos (los 12 Klaus acertando y fallando,
  mecha agotada, Prüfungen, tienda con la fila llena).

Antes de una clase, no subas cambios: un despliegue reinicia el servidor (las salas se guardan en disco, pero mejor no).
