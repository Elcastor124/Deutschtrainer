# Libretas de estudio

Cada alumno tiene una libreta pequeña en la esquina inferior derecha de la página. Se abre como un libro 3D, pasa las páginas hasta la última escrita y permite escribir, dibujar, subrayar, poner notas y hacer mapas mentales. Todo se guarda solo en su cuenta.

> Estado: fases A, B y C hechas. La libreta de estudio está en las páginas de estudio de la web y en las presentaciones; la de examen, en los exámenes de práctica. Lo visual se revisa en `/preview/libreta`.

## Qué tiene cada alumno

| Hueco | Tipo | Quién escribe | Nota |
|---|---|---|---|
| 0, 1, 2 | `study` | siempre, con cuenta | para clase y repaso |
| 3, 4 | `exam` | solo durante un examen activo (lo decide el servidor) | el profesor **no** las ve por defecto |

- Hasta **30 páginas** por libreta. Cada página es una rejilla de 240×320 (3:4) con papel de rayas.
- Sin cuenta, la libreta pide iniciar sesión: no se guarda nada anónimo.

## Cómo se guarda una página (formato v1)

Una página es una lista de operaciones en JSON (`shared/notebooks.ts`, `PageDoc`), comprimida con gzip y enviada en base64.

| `t` | Operación | Datos |
|---|---|---|
| `s` | trazo de pincel (con `hl: 1`, subrayador) | color `c` (0–9), grosor `w`, puntos `p` (codificados por diferencias) |
| `e` | goma | grosor `w`, puntos `p` |
| `x` | texto | `x, y, c, z` (1 o 2), `s` (hasta 600 caracteres) |
| `r` `o` | rectángulo, elipse | caja, color y relleno opcional |
| `l` | línea o flecha | extremos, color, punta `a`; puede unir dos objetos (`from`, `to`) |
| `n` | nota adhesiva | caja, color, texto |
| `m` | sello | posición y tipo `k` |
| `k` | idea del mapa mental | caja, color, texto (hasta 120), padre `p` (un árbol: sin ciclos) |

- El servidor valida **todo** (`validatePageDoc`): tipos, rangos, claves desconocidas, tamaños y el árbol del mapa mental.
- El texto se pinta siempre como texto, nunca como HTML.
- Al descomprimir hay un tope de tamaño (`maxOutputLength`), así que una «bomba gzip» no puede hincharse.

## Servidor (`server/notebooks.ts`)

- **Ficheros:** uno por cuenta y libreta, `DATA_DIR/nb-<cuenta>-<hueco>.json`. Se leen cuando hacen falta (caché LRU) y se escriben 300 ms después del último cambio, de forma atómica.
- **Borrar es de verdad:** el fichero se sobrescribe con `{"v":1,"deleted":true}`. Esa marca vacía es también lo que llega a la copia en la nube, que nunca borra filas.
- **Rutas** (todas con `sameOriginJson` y la sesión de alumno; cada alumno solo llega a las suyas):
  - `GET /api/notebooks`: las libretas, sus páginas, los límites y el estado del examen.
  - `GET /api/notebooks/:slot/page/:id`: una página (`data` en base64).
  - `POST /api/notebooks/:slot/page/:id`: guarda `{ baseRev, data, after? }`. Un `baseRev` viejo devuelve **409** con la versión del servidor.
  - `POST …/page/:id/delete`, `POST …/:slot/title`, `POST …/:slot/clear`, `POST …/:slot/delete`.
- **Errores con código:**

| Código | Significado |
|---|---|
| 400 | datos no válidos |
| 401 | sin sesión |
| 403 | libreta de examen bloqueada |
| 409 | conflicto |
| 413 | por encima del límite (`page`, `notebook`, `account`, `total`) |
| 429 | demasiados guardados (con `Retry-After`) |

- **Nunca se registra en los logs el contenido de las páginas.**

### Límites (variables de entorno, con sus valores por defecto)

| Variable | Por defecto | Qué limita |
|---|---|---|
| `NOTEBOOK_PAGE_MAX_KB` | 100 | una página comprimida |
| `NOTEBOOK_MAX_KB` | 3072 | una libreta |
| `NOTEBOOK_ACCOUNT_MAX_KB` | 15360 | todas las libretas de un alumno |
| `NOTEBOOK_TOTAL_MAX_MB` | 600 | todo el servidor |
| `NOTEBOOK_SAVES_PER_MIN` | 60 | guardados por cuenta |
| `NOTEBOOK_SAVES_PER_IP_MIN` | 300 | guardados por IP |
| `NOTEBOOK_READS_PER_MIN` | 240 | lecturas por cuenta |
| `NOTEBOOK_EXAM_PER_MIN` | 20 | avisos de inicio y fin de examen por cuenta (no gastan los de guardar) |

### Tamaños medidos (19-12-2026, tal como se guardan: gzip + base64)

| Contenido | Tamaño |
|---|---|
| página vacía | 0,1 KB |
| media página escrita a mano (80 trazos) | ~4 KB |
| página llena escrita a mano (190 trazos) | ~10 KB |
| 2.000 caracteres de texto | ~1–2 KB (el texto real comprime menos que el de prueba) |
| mapa mental de 12 ideas | ~0,4 KB |
| página mixta (escritura + texto + mapa) | ~6 KB |
| **peor caso**: 60.000 puntos (el máximo) | ~39 KB (muy por debajo del límite de 100 KB) |

Así, una libreta llena (30 páginas densas) ocupa unos **300 KB**, y el peor caso ronda 1,2 MB, por debajo de los 3 MB por libreta. Un alumno que llene sus tres libretas de estudio: ~1 MB.

## Exámenes (`server/exam-sessions.ts`, `src/notebook/ExamNotebook.tsx`)

Decisión del 19-12-2026: **cuenta cualquier examen**, también el simulacro que el alumno empieza solo.

- **Qué exámenes:** `EXAM_RULES` en `shared/notebooks.ts`. Cada uno lleva su duración máxima con margen y si se puede pegar texto.
  - `horen-001` a `horen-003` y `lesen-001` a `lesen-003`: 75 min.
  - `road-a1-a2`: 120 min.
  - Todos permiten pegar.
- **Cuándo empieza y acaba:** mientras el alumno hace el examen, la página avisa al servidor.
  - En modo práctica, desde que entra hasta que corrige.
  - En una sala del profesor, solo el alumno y solo mientras el examen está en marcha o en pausa.
  - `POST /api/notebooks/exam/start` con `{ examId }` y `POST /api/notebooks/exam/finish` con `{ token }`.
  - Estas dos rutas tienen su propio límite (20 por minuto y cuenta, `NOTEBOOK_EXAM_PER_MIN`) y no gastan el de guardar páginas. Piden sesión y JSON del mismo origen.
  - Si el alumno se va sin más, la sesión **caduca sola**: duración del examen + 15 min.
  - Recargar el mismo examen no alarga el plazo.
- **Ficha (`token`):** cada `start` devuelve una ficha aleatoria nueva, también al reanudar el mismo examen (el plazo no cambia).
  - Solo un `finish` con la ficha vigente termina la sesión. Sin ficha, con otra o con la de un inicio anterior responde 200 con `ended: false` y la sesión sigue.
  - Así un aviso de fin rezagado (otra pestaña, el doble efecto de React StrictMode, un `keepalive` que llega tarde) no termina una sesión más nueva.
  - Con dos pestañas del mismo examen, la ficha buena es la de la última que lo empezó.
- **Al terminar, primero lo pendiente:** antes de avisar del fin, el cliente envía lo que quede en la cola de guardado de la libreta abierta (`src/notebook/exam-bus.ts`).
  - La libreta registra ahí su «enviar ya» mientras está montada; al desmontarse deja apuntado su último envío para que el fin también lo espere.
  - Como mucho espera 8 s; después avisa del fin igualmente. El aviso sale con `keepalive`.
- **Prórroga de guardado (60 s):** tras un fin con la ficha buena, las libretas de examen de esa cuenta siguen aceptando **escrituras** durante un minuto.
  - Cubre el último guardado que llega tarde (la cola espera 1,5 s, o sale al cerrar la página).
  - Leer y la lista ya las dan por cerradas.
  - Las de estudio se abren en el acto, sin esperar a la prórroga. Si siguieran bloqueadas, un guardado de estudio en ese minuto recibiría 403 y la cola lo dejaría parado hasta recargar.
  - Un `start` durante la prórroga la borra y empieza un examen normal.
- **Cerrar la pestaña a mitad (`pagehide`):** mientras dura el examen, la página escucha `pagehide` y avisa del fin en el acto, con `keepalive`.
  - No espera a la cola: la libreta envía lo suyo al ocultarse la página y la prórroga recoge lo que llegue después.
  - Así las de estudio no se quedan bloqueadas hasta que caduque la sesión (hasta 135 min).
  - Si el alumno vuelve con «atrás» a la página guardada en caché (`pageshow` con `persisted`), el examen se vuelve a empezar con ficha nueva.
- **Qué cambia:** durante el examen se abren las libretas 4 y 5 (de examen) de esa cuenta y se cierran las de estudio, que ni se ven.
  - En la esquina del examen aparece el librito; al abrirlo carga directamente la libreta de examen.
  - Si el examen empieza o acaba con el libro abierto, se cierra; lo escrito ya está en la cola de guardado.
- **Lo escrito se conserva** entre exámenes: no se vacía al empezar otro. El alumno puede vaciarla cuando quiera.
- **Límites conocidos:**
  - Es débil a propósito: un alumno puede empezar un simulacro cuando quiera para abrir sus libretas de examen. Eso es lo que significa «cualquier examen».
  - Las sesiones viven en memoria. Si el servidor se reinicia a mitad de un examen, las libretas de examen se cierran hasta que se recargue la página del examen.

## Dónde aparece (Fase B)

- **En la web:** `StudyNotebook` (montado en `App.tsx`) pone el librito en las páginas de estudio, solo con sesión de alumno: inicio, curso, temas, biblioteca, teoría, Unterricht, práctica, misión, hablar, escribir y Mi espacio (`STUDY_ROUTES`).
  - Queda fuera de los exámenes (llevan su libreta de examen), los juegos, el área del profesor y las vistas previas.
  - Vive por encima de las rutas: al cambiar de página, el libro sigue ahí.
- **En las presentaciones** (`/presentaciones/*.html`, que no se editan porque tienen huella): al servirlas, el servidor añade `<script type="module" src="/notebook-embed.js">` antes del último `</body>` (`shared/notebook-embed.ts`).
  - En desarrollo, Vite hace lo mismo con `/src/notebook/embed.tsx`.
  - El fichero en disco no cambia.
  - Solo se monta si hay sesión de alumno, así que el profesor que proyecta no la ve.
  - `vite.config.ts` compila esa entrada aparte con nombre fijo. La libreta se carga con un import dinámico, para que traiga su CSS.
- **Convivencia con las presentaciones:**
  - La raíz se llama `dt-nb`, porque las presentaciones ya usan `.nb` para sus botones.
  - Con la libreta abierta, ninguna tecla llega a la página de debajo (captura en `window`), así que no pasan diapositivas ni se abren sus atajos.

## Cliente (`src/notebook/`)

| Fichero | Función |
|---|---|
| `NotebookDock.tsx` | El libro de la esquina y la secuencia de abrir y cerrar. También recuerda su posición, giro y tamaño (`dt:nb:xf`) y lo mantiene a la vista (`clampXf`). |
| `NotebookPanel.tsx` | El editor colocado sobre la página derecha del libro 3D. Incluye la barra de herramientas, las pestañas y los avisos de guardado y de conflicto. |
| `PageCanvas.tsx` | Dibujo y entrada. El puntero se lleva a la página deshaciendo el giro y la escala del libro (`toBook`). |
| `model.ts` | El modelo de la página: deshacer/rehacer (200 pasos), goma, texto y el mapa mental (coloca las ideas hijas sin que se solapen). |
| `render.ts` | Dibujo suave por capas. |
| `font.ts` | Medida del texto (6 × 12 unidades por carácter y línea). |
| `sync.ts` | `SaveQueue`, descrita abajo. |
| `scene3d.ts` | three.js cargado bajo demanda: sombreado de dibujo animado, las 11 tapas (`skins.ts`), la ráfaga de páginas que se curvan al abrir y el paso de página. |
| `NotebookPreview.tsx` | `/preview/libreta`, una página para revisarlo todo. |
| `ExamNotebook.tsx` | El librito durante un examen: avisa del inicio y el fin, y carga la libreta aparte, solo entonces. |

`SaveQueue` (en `sync.ts`) es lo que evita que se pierda trabajo:
- Guarda 1,5 s después del último cambio. Cada página tiene su propio `rev`.
- Sin conexión, o si el servidor no responde detrás del proxy (**502/503/504**): guarda el cambio en `localStorage` (por cuenta) y reintenta con una espera creciente (1 s … 30 s). También reintenta al volver la conexión y al recargar la página.
- 409: aviso «Esta página cambió en otro sitio», para elegir entre la versión del servidor y la mía.
- 400/403/413: un aviso, sin reintentos infinitos.
- Al cerrar sesión: borra todo lo local de esa cuenta.

## Copia en la nube (`server/cloud-sync.ts`)

Los ficheros `nb-*.json` van a Supabase como el resto de `DATA_DIR`. Con las libretas puede haber miles de ficheros, así que:
- Cada 5 s solo vuelve a leer los ficheros cuya **fecha o tamaño** cambió. Una vez cada 60 vueltas, y siempre al apagar, los relee todos, como red de seguridad. (Riesgo residual: una reescritura del mismo tamaño en el mismo milisegundo se sube en la siguiente pasada completa.)
- Las subidas van en **tandas de ~4 MB**.
- Al arrancar restaura **en páginas de 200** filas.

## Probado a mano (19-12-2026, servidor de prueba con un `DATA_DIR` temporal)

- **Servidor caído mientras se escribe:** el aviso dice «Sin conexión · se guardará al volver». Cuando el servidor vuelve, se guarda solo en unos 5 s, sin recargar. Si se recarga la página después, lo pendiente se sube al abrir la libreta. (Una vez, en medio de una recarga en caliente del código de desarrollo, se quedó en «Guardando…» hasta recargar; en la prueba limpia no ha vuelto a pasar.)
- **Reinicio del servidor:** las páginas y versiones guardadas siguen ahí.
- **Dos pestañas:** cada una escribe sobre la versión de la otra. La segunda recibe el aviso de conflicto, y «Conservar la mía» la sube como la versión siguiente.
- **Libro movido, girado y escalado:** los trazos caen justo bajo el puntero. Pasar página y cerrar funcionan.

## Pendiente (necesita una decisión)

1. **Espacio en Supabase:**
   - El plan gratuito tiene 500 MB, y `NOTEBOOK_TOTAL_MAX_MB` vale 600 MB por defecto.
   - En producción habría que bajarlo, por ejemplo a 300, para que quepa en el plan, o ampliar el plan.
2. **Dónde aparece (Fase B):** enlazar la libreta de estudio desde las presentaciones y el curso, y abrir la página de la Lektion en curso.
