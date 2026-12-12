# Modo Navidad (skin de temporada)

Copia de trabajo aislada de `Elcastor124/Deutschtrainer` (rama `skin/navidad`, push desactivado). Nada de esto está en producción.

## Qué es
Una skin de toda la web, no una skin más de la colección de Klaus. La identidad no cambia (negro · rojo · oro); se añade nieve y abeto.

- **Activación:** `html[data-dt-season="xmas"]`. Se enciende sola del 1 de diciembre al 6 de enero; no hay botón en la barra: `?navidad=1` la fuerza fuera de fechas y `?navidad=0` la apaga en ese navegador.
- **Klaus:** las demás skins NO llevan gorro. El gorro de Papá Noel (`_fg_season_hat` en `public/klaus/klaus-renderer.js`) solo lo llevan las dos skins de Adviento que lo tienen en su diseño (`XMAS_HAT`: Bescherung y Winterschal). Frases navideñas intercaladas en `src/klaus/comments.ts`.
- **Movimiento:** la pose base (`compute_pose`) respira, se mece y mueve orejas, bigotes y mirada en todas las skins; el desplazamiento crece con el tamaño del lienzo. Las cuatro skins de Adviento se animan en `_bg_xmas` (lo que cae o sube) y `_fg_xmas` (alas, regalo, cola, bufanda). Para revisar una animación sin abrir la web: `node art/skins/sheet.mjs salida.png skin:t1,t2[:estado]`.
- **Ambiente** (`src/season/SeasonLayer.tsx`): nevada, nieve posada sobre las tarjetas de la portada (`.dt-card`; cualquier otra superficie se apunta con `data-xm-cap`), guirnalda de luces bajo la barra y el trineo de Klaus con tres renos y banderola en alemán (cada 70–120 s; el primero a los 7 s).
- **Adventskalender:** página propia `/adviento` (ver abajo). El botón flotante (`src/season/Advent.tsx`) solo lleva a ella.
- **Portada:** dos tarjetas de evento (`src/season/SeasonEvents.tsx`): «Adventskalender» y «Regala una semana de Plus».
- **Marca:** gorro en el logo de la barra y «Frohe Weihnachten» en la pantalla de carga.

## Adventskalender (`/adviento`) y regalo de Nikolaus (`/regalo/CODIGO`)
- **Render:** casita de madera con 24 puertas hecha con un script de Blender (`art/adviento/build_calendar.py`, Cycles en GPU, sin assets externos). Genera en `public/adviento/` seis fotogramas (`frame-0…5.webp`, todas las puertas a 0°–86°), `niche-1…24.webp` (cada casilla abierta, renderizada aparte al 400 %, para el zoom del diálogo) y `src/adviento/calendar-map.ts` (dónde cae cada puerta). La web recorta de cada fotograma solo la puerta que toca y la pinta en un `<canvas>`: así cada puerta se abre por separado. Las casillas de skin muestran la skin real: `node art/skins/export-skins.mjs` la exporta del motor a `art/adviento/tex/` y Blender la pone como lámina luminosa.
  `blender -b -P art/adviento/build_calendar.py -- --final` (≈3 min). `--preview` = 512 px en `art/adviento/preview/`. Tras renderizar, rehacer `thumb.webp` y `nikolaus.webp` (recortes para la portada).
- **Reglas** (`shared/advent.ts`, `server/advent.ts`, API `/api/advent/*` en `server/index.ts`): una puerta por día del 1 al 24; las atrasadas valen hasta el 6 de enero. Lo decide el servidor (día de Madrid). Sin cuenta se ve la palabra; los premios piden cuenta.
- **Premios:** cajas de skin (1, 4, 8, 13, 19, 22) · cajas doradas (2, 5, 7, 9) · 1 día de Plus (3, 11, 21) · skins exclusivas de línea de neón Krampus (10), Winterschal (14), Engel (17) y Bescherung (24), que no salen en las cajas (`exclusive` en `shared/klaus-skins.ts`) · resto, palabra.
- **Cajas doradas y puertas vueltas a cerrar (11-12-2026):** las palabras 2, 5, 7 y 9 (ya pasadas) pasaron a llevar una caja dorada (`{ kind: 'box', gold: true }`) y se volvieron a cerrar para todos (`ADVENT_RECLOSED` en `shared/advent.ts`). No se borra nada de `claims`: `server/advent.ts` guarda en `bonus` quién cobró ya cada caja; hasta entonces la puerta sale cerrada (aunque se abriera antes) y se abre una sola vez más. Sobrevive a reinicios y quitar el día de la constante lo deja todo como estaba. Las doradas se suman a `klaus.boxes` y se cuentan en `klaus.gold` (nunca más que `boxes`); en `/klaus` se abren primero, con `GOLD_RARITY_WEIGHT` en lugar de `RARITY_WEIGHT` (`shared/klaus-skins.ts`). Con la colección vacía, legendaria o mítica pasa de ~3,5 % a ~32 %. `/klaus` enseña la probabilidad real de cada rareza para la próxima caja (`rarityOdds`, según los Klaus que faltan). Render: `REWARD` en `build_calendar.py` (`goldbox`); `--niche-days 2,5,7,9` y `--out DIR` para rehacer solo esas casillas o comparar.
- **Puerta 6 (Nikolaus):** da un enlace `/regalo/CODIGO` para UN amigo nuevo. El amigo recibe 7 días de Plus al hacer su primera práctica; quien regala gana una caja. Antiabuso como las invitaciones: cuenta de menos de 48 h, no vale el propio, no se acumula con una invitación, máx. 3 altas con regalo por IP y día.
- **Probar otros días:** `node scripts/navidad-dev.mjs --adviento=2026-12-24` (variable `ADVENT_TODAY`; no definirla en producción).
- **Tests:** `tests/advent.test.ts`.

## Dónde se calma
`seasonMode()` en `src/season/season.ts`:
- `full`: portada, curso, juegos, ranking, mi espacio…
- `quiet` (solo el gorro del logo + nevada ligera): práctica, partidas, exámenes, escribir/hablar con Klaus, misión, teoría y formularios (entrar, registro, cuenta, tablón, Plus).
- `none`: Teacher OS y pantallas del profesor.

«Efectos: no» o movimiento reducido del sistema quitan nieve y trineo; la guirnalda queda fija y el gorro del logo se mantiene.

## Enfoques considerados
1. **Skin nº 53 de Klaus + CSS suelto** — descartado: entraría en las lootboxes y rompería los tests que cuentan 52.
2. **Tema por atributo + capa de ambiente propia** (elegido) — un bloque de tokens (§4 de `tokens.css`), una carpeta `src/season/`, y un único gancho en el motor de Klaus.
3. **Ilustraciones generadas (Higgsfield)** — no usado (0 créditos): el estilo de la web es línea vectorial y solo el vector se puede animar al galope.

## Probar
```
node scripts/navidad-dev.mjs      # servidor 4848 + web http://localhost:5183
```
- `?trineo=1`: el trineo sale al segundo de cargar.
- Consola: `dispatchEvent(new Event('dt:sleigh'))` lanza una pasada; `dispatchEvent(new CustomEvent('dt:sleigh', { detail: { freeze: 0.5 } }))` lo deja quieto a mitad de vuelo.

## Llevarlo al repo real
El calendario añade `src/adviento/`, `public/adviento/`, `art/adviento/`, `shared/advent.ts`, `server/advent.ts` y toques en `server/index.ts`, `server/plus-billing.ts`, `shared/routes.ts`, `shared/klaus-skins.ts`, `src/views/Auth.tsx`, `Landing.tsx` y `KlausSkins.tsx`. En producción hace falta que `DATA_DIR/advent.json` persista como el resto de JSON.

El resto de cambios están en `src/season/`, `tokens.css` (§4), `klaus-renderer.js` (función `_fg_season_hat` + una línea en `paint_klaus`), `KlausFigure*.tsx`, `comments.ts`, `LearningNav.tsx`, `App.tsx`, `main.tsx` e `index.html`.

## Cómo quitar la Navidad
- **Se quita sola:** fuera del 1 de diciembre – 6 de enero no se enciende nada y el calendario se cierra.
- **Apagarla ya, sin borrar código:** `XMAS_ENABLED = false` en `shared/season-config.ts` y desplegar. Desaparecen nieve, guirnalda, trineo, gorro del logo, frases, tarjetas de portada, enlace flotante y el calendario (cliente y servidor). `?navidad=1` deja de forzarla. Las skins ya ganadas se conservan.
- **Borrarla del todo:** eliminar `src/season/`, `src/adviento/`, `public/adviento/`, `art/`, `server/advent.ts`, `shared/advent.ts`, `shared/season-config.ts`, `scripts/navidad-dev.mjs`, `tests/advent.test.ts` y este documento; el compilador señala los pocos sitios que los importan (`App.tsx`, `main.tsx`, `Landing.tsx`, `Auth.tsx`, `server/index.ts`, `comments.ts`), más el bloque «Modo Navidad» de `index.html` y la sección de temporada de `src/design/tokens.css`. Las cuatro skins de Adviento viven en `shared/klaus-skins.ts` y `public/klaus/klaus-renderer.js`: no borrarlas mientras haya alumnos que las tengan.
