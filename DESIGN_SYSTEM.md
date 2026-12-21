# Design system — Ash Labs Deutsch

**La web actual es la fuente de verdad visual.** Este sistema no introduce una identidad nueva: nombra lo que ya existe.
Todos los tokens viven en **`src/design/tokens.css`** (se importa primero en `src/main.tsx` y se publica como `/design-tokens.css`).
Los valores se movieron sin cambios desde `styles.css` y `brand.css`; se comprobó que los estilos calculados de `/`, `/jugar`, `/practica` y `/tema/1` son idénticos antes y después.

## Identidad en una línea
Negro lacado · **rojo señal** · **oro** (los colores de Alemania) · papel cálido como tinta. Tipografía Space Grotesk + JetBrains Mono + Doto (pantallas de puntos). Acto II («workshop») invierte el aparato a papel con las mismas variables.

## Dos familias de nombres (ambas válidas, mismos colores)
| Familia | Dónde se usa | Ejemplos |
|---|---|---|
| **Aparato** (históricos) | pantallas de juego: BlackCard, Jenga, boxeo, Road, taller | `--void --body --cap --line --steel --paper --signal --gold --dot --sans --mono --r-key --r-panel` |
| **Marca `--dt-*`** | portada, hub, curso, presentaciones y juegos nuevos | `--dt-black --dt-ink-0..3 --dt-paper --dt-red --dt-gold --dt-muted --dt-display --dt-mono --dt-dot` |

**Regla:** código nuevo usa `--dt-*`; no renombres los históricos (cambiaría pantallas ya validadas). Las coincidencias son: `--signal = --dt-red = #FF3832`, `--gold = --dt-gold = #E9B949`, `--paper = --dt-paper = #F2F1EE`.

## Referencia rápida
- **Color:** fondos `--dt-ink-0…3` (de más oscuro a más claro), texto `--dt-paper`, secundario `--dt-paper-2` / `--dt-muted`, líneas `--dt-hair` / `--dt-hair-2`, acento `--dt-red` (+ `-deep`, `-glow`), premio `--dt-gold` (+ `-deep`, `-glow`). Cofres: `--bronze --silver --gold`; negro = BlackCard.
- **Tipo:** `--dt-t-hero|h1|h2|h3|body|small` (todos `clamp`, fluidos). Titulares y UI: `--dt-display`; metadatos en mayúsculas con tracking: `--dt-mono`; marcadores/puntos: `--dt-dot`.
- **Espaciado:** `--dt-space-1…11` = 4 · 6 · 8 · 10 · 12 · 14 · 16 · 20 · 24 · 32 · 48 px; márgenes de página `--dt-pad`, ancho máximo `--dt-max`, gutter de juego `--gut`.
- **Radios:** `--dt-r-sm 10` · `--dt-r-ctl 12` · `--dt-r-md 16` · `--dt-r-lg 24` · `--dt-r-xl 32` · `--dt-r-pill 999`; teclas del aparato `--r-key`, paneles `--r-panel`.
- **Sombras:** `--dt-shadow-1` (tarjeta), `--dt-shadow-2` (superficie elevada), `--dt-shadow-red` (CTA); tecla con recorrido: `box-shadow: var(--dt-key-shadow)` con `--depth: 3–6px`.
- **Estados y juegos:** `--dt-ok` (acierto, el verde ya usado en Road). El boxeo usa además `--dt-corner-blue` / `--dt-corner-blue-deep`: es el azul **semántico** de la esquina azul del ring y solo se usa en el ring y sus marcadores.
- **Movimiento:** `--dt-ease`, `--dt-spring`, `--dt-ease-in`; duraciones `--dt-fast 160ms`, `--dt-med 420ms`, `--dt-slow 900ms`. Respeta `prefers-reduced-motion`.

## Cómo usarlos
**En la app (React/Vite):** no importes nada; los tokens ya están cargados. Escribe `color: var(--dt-paper); border-radius: var(--dt-r-md);`.

**En una presentación o minijuego independiente (HTML):**
```html
<link rel="stylesheet" href="/design-tokens.css">
<style>body{background:var(--dt-ink-1);color:var(--dt-paper);font-family:var(--dt-display)}</style>
```
Las fuentes (Space Grotesk, JetBrains Mono, Doto) las carga el bundle de la app; un HTML independiente debe incluir sus propios `@font-face` o aceptar el *fallback* del token (`system-ui`, `ui-monospace`).

## Reglas
1. **Ningún hex, `rgba()`, fuente, radio o sombra nuevos fuera de `tokens.css`.** Si falta uno, se añade ahí (PR pequeño) con su motivo.
2. Contraste mínimo AA: `--dt-muted` (#9a9892) pasa 7:1 sobre `--dt-ink-1`; no pongas texto `--dt-red` pequeño sobre `--dt-ink-3`.
3. Un tema = un bloque de sobrescritura de variables (`body[data-theme='workshop']`), nunca valores sueltos en los componentes.
4. Un componente nuevo se diseña con tokens y no depende de `styles.css` (~1 100 líneas, compartido); su CSS vive junto a él (`Componente.css`).

## Boxeo
El boxeo usa la navegación común y los tokens de la marca en todo su «cromo» (paneles, botones con recorrido, respuestas, avisos): sus variables `--bx-*` ya apuntan a tokens (bloque «Coherencia» al final de `src/boxing.css`). La ilustración del ring conserva su paleta propia.

## Presentaciones: una sola paleta
Todas las clases de `public/presentaciones/` comparten la paleta de la web. Los valores viven en `tokens.css` §6; cada presentación los aplica con un bloque `/* PALETA DE MARCA */` al final de su `<style>` que reasigna sus variables locales (`--teal`, `--sky`, `--purple`…) a tokens.
- **Escenario (fondo de diapositiva):** `--dt-stage` (base: negro lacado con brillo rojo), `--dt-stage-red` (sección de impacto, problema, juego), `--dt-stage-gold` (pausa, premio, regla clave, cierre), `--dt-stage-ink` (sección neutra), `--dt-stage-grid` (ejercicios). **Nunca** un fondo teal, azul, morado, rosa, naranja o amarillo a pantalla completa, ni rojo/oro planos a pantalla completa.
- **Texto:** `--dt-paper`; secundario `--dt-paper-2` / `--dt-muted`. Titular en papel con la palabra clave en rojo u oro.
- **Acentos:** rojo = acción principal, error, verbo o énfasis; oro = premio, pista, resalte de palabra, botón secundario; `--dt-ok` = acierto; `--dt-blue` solo como categoría didáctica.
- **Colores didácticos (iguales en todas las clases):** género **der** `--dt-genus-m` (azul) · **die** `--dt-genus-f` (rojo) · **das** `--dt-genus-n` (verde) · **Plural** `--dt-genus-pl` (oro). Conectores **weil** azul · **obwohl** oro · **dass** verde · **wenn** papel · **deshalb** rojo (`--dt-k-*`). Dos equipos o alumnos (marcador A · B): `--dt-team-a` azul · `--dt-team-b` rojo.
- **Rellenos:** un relleno vivo (rojo, oro, verde, azul, papel) lleva texto `--dt-on-accent` (negro), como los botones de la web; `--dt-red-deep` y `--dt-ok-deep` llevan texto papel.
- **Superficies:** tarjeta oscura `--dt-ink-2` + `--dt-hair(-2)`; tarjeta clara (respuesta destapada, tablas) `--dt-paper` + `--dt-black`; velo de categoría `color-mix(in srgb, <color> var(--dt-tint), var(--dt-ink-2))` con borde al `var(--dt-tint-line)`.
- **Cromo:** barra de progreso roja (`--dt-red-deep → --dt-red`); temporizador y notas sobre tinta; confeti rojo · oro · papel · verde · azul.
- **Canvas y JS:** `fillStyle` de un canvas no entiende `var()`: lee el token con `getComputedStyle(document.documentElement).getPropertyValue('--dt-red')`.
- **Ilustraciones** (escenas, 3D, emojis, mapas) conservan su paleta como el ring del boxeo; sus rótulos y tarjetas siguen estas reglas.
- **Comprobación:** `node scripts/pres-shots.mjs [id]` captura cada estado en `shots/pres/<id>/` y escribe `contraste.json` (texto contra su fondo real, AA 4.5:1 o 3:1 en grande); `REVEAL=1` también abre las tarjetas de respuesta. Objetivo: 0 avisos.
- Al tocar una presentación, actualiza **solo** su `sha256` en `catalogo.json` (no relances `import-presentations.mjs`: reimporta desde `../` y pisaría los cambios). Los PDF no se regeneran.

## Deuda conocida (no tocada en este PR, a propósito)
- `editorial.css` sobrescribe `--dt-black` a `#080808` en la portada (el token global es `#0A0A0A`); `intro-v2.css` y `weekly-points.css` repiten hex como `--intro-*`/`--wp-*`. Unificar en un PR visual aparte.
- **Presentaciones (`public/presentaciones/`)**: migradas a los tokens de marca (fondos negro lacado, texto papel, rojo para acentos, Space Grotesk / JetBrains Mono / Doto, y `/design-tokens.css` enlazado). Los colores semánticos se conservan (acierto/error, categorías de conectores). Las huellas de `catalogo.json` se actualizaron tras la migración (solo el campo `sha256`, mismo procedimiento que el script de importación). Pendiente: títulos grandes que se cortan en móvil en algunas presentaciones (tamaños fijos pensados para proyección).
- Hay ~385 literales hex en el CSS de `src/` (incluidos los de los propios tokens) (los más repetidos: `#f2f1ee`, `#0a0a0a`, `#e9b949`, `#ff3832`): equivalen a tokens existentes y pueden sustituirse gradualmente.
