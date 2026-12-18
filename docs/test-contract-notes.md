# Expectativas obsoletas de pruebas de navegador (diagnóstico de `/practica`)

Resultado del diagnóstico: **no había ningún error funcional en `/practica`**. Las pruebas esperaban una interfaz anterior a dos commits de la propia web.
Comprobado con una sonda en navegador real: `?temas=` preselecciona, iniciar práctica, responder, recargar a mitad, «Continuar» y retomar la MISMA pregunta funcionan, sin errores de consola.

## Causas (con su origen)

| Esperaba la prueba | Contrato vigente | Origen |
|---|---|---|
| `form.home` / `form` con `input.field` en `/practica` | El formulario es `form.panel.stack` (ahora con `data-practice-form`). | `c247036` (selector de temas en tarjetas) |
| Recargar a mitad **retoma sola** la sesión | Se muestra el selector y la oferta «Continuar»; no reanuda sola. | `f733e28` («selector de temas primero, sin autoarranque») |
| Temas como `.chips .btn[aria-pressed]` | Tarjetas `.tp-tile[aria-pressed]` (`TopicPicker`). | `c247036` |
| `/jugar` y `/jenga`: `.home-card`, `.home-title`, `.chips` | `section[aria-labelledby=gs-teacher]`, `form[aria-labelledby=gs-student]`, `.setup-head h1`, `.tp-tile`. | `c247036` |
| Enlace de menú `/road-to-b1` y ancla `/#juegos` | «Exámenes» (`/examenes`) y «Juegos» (`/juegos`, página propia). | cambio de navegación local (`f9ef2f0`) |
| `/#juegos` en la portada (captura de `brand-ui`) | La portada ya no tiene la sección de juegos; ahora captura `#route-title` («De «Hallo» al examen»). Los juegos están en `/juegos`. | navegación local (`f9ef2f0`) |
| Pata SVG (`[data-klaus-paw]`, `.klaus-rig`, `[data-klaus-signature]`) | Figura dibujada por el motor Canvas (`[data-klaus-engine=canvas]`); el SVG queda como respaldo. | port de skins (`cfc08d3`) |

## Qué se cambió y qué no

- Se cambiaron **solo selectores y el paso «Continuar»**; ninguna comprobación se eliminó ni se relajó. Donde el contrato cambió, la prueba comprueba el contrato nuevo (p. ej. tras Continuar se retoma la misma pregunta y desaparece el selector).
- Único cambio de código: `data-practice-form` en el formulario de `Practice.tsx`, un gancho estable para pruebas que sobrevivirá al rediseño del selector de temas.
- La comprobación de «firma canónica de Klaus» en `klaus-hidden-browser.mjs` ahora mide tinta en el lienzo (antes buscaba un nodo SVG).

## Pendiente (fuera de este alcance)

- `scripts/hub-ui.mjs` y `scripts/road-ui.mjs` siguen desfasados (ver diagnóstico previo: 8 enlaces frente a 10 del catálogo; la sala está en `/road-to-b1/level-1`).
- Cuando se aplique el rediseño del selector de temas, los selectores `.tp-tile` deberán actualizarse de nuevo; `data-practice-form` no debe cambiar.

## Rediseño visual (rama visual-overhaul)

- `scripts/practice-ui.mjs` pulsaba el primer `[role=radio]` de la página para elegir «10 preguntas». El nuevo selector de `/practica` pone antes el control de **Nivel** (A1/A2/Todos, B1–C2 «Próximamente»), así que ese clic elegía «Todos» y la sesión salía con 15 preguntas (el tamaño guardado). La función no cambió: «10» sigue existiendo y funciona. La prueba ahora pulsa dentro del grupo con nombre accesible «Preguntas por sesión».
- `src/hub.test.ts` exige el texto «Todo el banco» en `/practica`; se mantiene en la cabecera nueva (no se cambió la prueba).
- `tests/klaus-hidden-browser.mjs` falló de forma intermitente con el rediseño (y nunca en HEAD): el formulario nuevo es más alto, al empezar la página seguía desplazada y el panel de Klaus se movía ~70 px después de medirlo. Era un fallo real (la partida aparecía a media página). Corregido en `Practice.tsx`: al empezar o continuar se vuelve arriba al instante. La prueba no se tocó.
- `tests/editorial-browser.mjs` no arranca servidor propio: necesita `EDITORIAL_BASE` (por defecto 127.0.0.1:5178). Contra el build de producción (`npm run build` + `server/index.ts` en un puerto y `EDITORIAL_BASE` apuntando a él) pasa 2/2, igual que HEAD. Contra Vite en modo desarrollo falla también en HEAD (línea 69), así que con el servidor de desarrollo no sirve como señal.

## Redet, clases nuevas y motion entre pestañas

- `tests/klasse-browser.mjs` pulsaba la **primera** lección de `/unterricht`. Con el banco nuevo (14 lecciones más, ordenadas A1 → A2) la primera ya no es `akk-01`; la prueba elige ahora `.kx-lesson[data-lesson="akk-01"]` explícitamente. El flujo comprobado es el mismo.
- Las lecciones nuevas (`server/ai/lesson-bank-a1.ts`, `lesson-bank-a2.ts`) llevan `verified: false` y se marcan «Borrador» en la lista hasta que el profesor las revise. Sus ejercicios de escucha se filtran solos mientras no exista el audio (misma regla que `akk-01`).
- `tests/klasse-lessons.test.ts` valida todo el banco (ids únicos, respuestas dentro de rango, huecos, pares, `ruleId` existentes, sin escucha sin texto, refuerzo).
- `tests/redet-browser.mjs` (nuevo): `/hablar` en modo práctica (sin IA): menú único, alta, escenario A2 bloqueado en A1, corrección «Ich habe 15 Jahre» → «Ich bin 15 Jahre alt», resumen, móvil sin desborde, consola limpia.

## Pata de Klaus y pantallas de acceso

- `tests/klaus-figure.test.ts` fijaba la ruta exacta del brazo antiguo (`M-3.3 1C-3.5 -8 -3 -18 -2.4 -28`), que dibujaba la pata en x=124 % del marco de la cara: flotaba separada de Klaus. El usuario pidió acercarla y rehacerla. La prueba conserva la intención (pata cerrada, 4 dedos `data-klaus-toe`, almohadilla `data-klaus-pad`) y ahora comprueba el contorno nuevo que nace bajo la mejilla (`translate(90.5 73.5)`). El motor Canvas (`public/klaus/klaus-renderer.js`, `_paint_behavior_overlay`) usa la misma geometría.
- Las pantallas sin sesión de `/hablar`, `/escribir` y `/unterricht` usan `src/klaus/KlausGate.tsx`; conservan las clases `.rd-gate`, `.kw-gate` y `.kx-gate` que buscan las pruebas.

## Modo libre, teoría, nav «… mit Klaus» y Tablón

- `tests/redet-browser.mjs`: antes esperaba «lista de 7 situaciones». La conversación libre ahora tiene su propio bloque
  (temas + «En blanco») y no se repite en la lista, para que cada botón lleve a un sitio distinto. La prueba pasa a pedir
  ≥ 6 situaciones guiadas, comprueba que «Conversación libre» no está en la lista y añade el recorrido del modo libre.
  El escenario `libre` del servidor no cambia.
- Navegación: «Hablar» → «Redet mit Klaus», «Escribir» → «Schreibt mit Klaus» (mismas rutas `/hablar` y `/escribir`) y
  nueva entrada «Tablón» (`/tablon`). Con 10 entradas la barra no cabe a 1366–1440 px: el menú desplegable pasa de
  ≤ 1360 px a ≤ 1440 px (brand.css y account.css). Ninguna prueba dependía del corte anterior.
- Tablón: `server/tablon.ts` + `tests/tablon.test.ts` + `tests/tablon-browser.mjs`. Solo cuentas de alumno con al menos una
  actividad (progreso, misiones, juegos o algo con Klaus: un borrador guardado o una conversación con mensajes) pueden abrir
  peticiones y apoyar. El autor nunca se muestra a otros alumnos. Retirar una petición no devuelve el cupo diario.
- Teoría: `GET /api/klaus/teoria` es pública y solo devuelve actividades de teoría, tabla y comparación (prueba en
  `tests/klaus-free.test.ts`). El resto de `/api/klaus/*` sigue exigiendo cuenta.

## Klaus solo para Plus (asignado desde Teacher OS)

- Regla del producto: Schreibt, Redet y Unterricht mit Klaus solo para cuentas Plus; el profesor asigna Plus en Teacher OS
  (`POST /api/teacher/students/:id { plan: 'plus' | 'free' }`). La teoría (`/api/klaus/teoria`) sigue pública y
  `/api/klaus/status` responde a cualquier cuenta para que la web pueda enseñar la pantalla «Klaus es parte de Plus».
- Expectativas obsoletas actualizadas (no se han borrado comprobaciones):
  - `tests/klaus-ai.test.ts`: el arnés da Plus a los alumnos (`user(alias, plan = 'plus')`) y, para conservar las
    pruebas de agotamiento de cuota, usa los límites pequeños (los de Free) también para Plus. El estado pasa de
    `plan: 'free'` a `plan: 'plus'`. Nueva prueba: una cuenta Free recibe 403 `code: 'plus'` en todas las rutas de Klaus.
  - `tests/klaus-free.test.ts`: la cuenta del arnés es Plus.
  - Pruebas de navegador (`klaus-writing`, `redet`, `klasse`, `tablon`): el servidor de prueba arranca con una
    contraseña de profesor aleatoria y `KLAUS_LIMITS_PLUS` pequeño (`tests/helpers/plus-browser.mjs`); Plus se da por
    Teacher OS, el camino real. `klaus-writing` y `klasse` comprueban antes que sin Plus sale la pantalla de Plus.
  - `klaus-writing`: «plan Free con 3 revisiones/día» pasa a «plan Plus (límites de prueba: 3 revisiones/día)».

## Conversación sin bloqueos, modo voz y límites nuevos

- Bug corregido: al agotar la cuota diaria (3 en Free / 25 en Plus) el campo de Redet quedaba «Conversación cerrada» y
  Schreibt bloqueaba «Revisar». Ahora la cuota cuenta solo mensajes CON IA; al agotarse (o si la IA gratis está
  saturada) Klaus sigue en modo práctica (motor local: guion + correcciones por reglas), sin límite. Sin IA real no se
  descuenta nada. En modo práctica el guion ya no repite la despedida: sigue con preguntas abiertas.
- Límites Plus: text 25→80, voiceSeconds 600→1800, ttsChars 12000→40000, klasseSessions 5→20, klasseAsks 30→40.
  Turnos por conversación 40→100. El techo real de la IA gratis es de OpenRouter: 50 peticiones/día por clave
  (2 claves = 100/día en total), comprobado en GET /api/v1/key (`free_model_daily_requests`).
- Expectativas obsoletas actualizadas:
  - `tests/klaus-ai.test.ts`: «la 4.ª revisión → 402» pasa a «la 4.ª revisión → 200 en modo práctica (`limited: true`)»
    con un proveedor marcado como real; y sin IA real no se descuenta cuota.
  - `tests/klaus-writing-browser.mjs`: «3 revisiones y el botón se desactiva» pasa a «5 revisiones seguidas y el botón
    sigue activo; modo básico: revisiones sin límite».
- Modo voz (Redet): `src/klaus/voice.ts` usa SpeechRecognition del navegador (de-DE) + la voz alemana del navegador.
  `tests/redet-voice-browser.mjs` lo prueba con un reconocedor simulado (Edge headless no tiene micrófono): prueba el
  bucle de la app, NO el reconocimiento real de voz.

## Plan Free: límites de curso y práctica, pestaña Plus y Lektion 1 sin Repaso

- Regla del producto: con plan Free, cada día 2 Lektionen NUEVAS (abrir sus diapositivas; las ya abiertas se releen
  siempre) y 2 prácticas nuevas en /practica (reanudar no cuenta; los juegos de /libre no cuentan). Sin cuenta, ni
  diapositivas ni práctica. Plus y profesor: sin límite. Lo decide el servidor (`server/free-access.ts`,
  `DATA_DIR/free-access.json`); las diapositivas bloqueadas redirigen a `/registro` o a `/plus?motivo=diapos`.
- Pestaña «Solicita tu suscripción Plus» (`src/components/PlusOffer.tsx`) con el número +34 611 778 791 (WhatsApp/llamar)
  en Redet, Schreibt, Unterricht, el curso, la práctica y la página `/plus`.
- Lektion 1 (Brücke A1) ya no tiene etapa de Repaso (`noReviewStep`): su presentación de repaso pasa a «Ver».
- Expectativas obsoletas actualizadas:
  - `tests/course.test.ts`: Lektion 1 = Ver → Practicar (antes Ver → Practicar → Repaso); progreso 1/2 (antes 1/3).
  - `src/hub.test.ts` y `tests/klaus-practice.test.ts`: /practica ya no tiene campo «Tu nombre» (practicar exige cuenta).
  - `tests/freeplay-server.test.ts`, `tests/hardening.test.ts`, `tests/server-ws.test.ts` arrancan con
    `DT_FREE_LIMITS=0`: prueban el /practica antiguo por dispositivo, códigos de alumno y reconexión, no el plan Free.
    Los límites se prueban en `tests/teacher-os.test.ts` («plan Free fuera de Klaus…») y `tests/plus-offer-browser.mjs`.
  - Pruebas de navegador que practicaban escribiendo un nombre (`klaus-browser`, `klaus-embedded-browser`,
    `klaus-global-effects-browser`, `klaus-hidden-browser`, `scripts/page-transition-ui`, `gamefeel-header-ui`,
    `practice-ui`, `progress-ui`, `overflow`): ahora crean una cuenta de prueba con Plus
    (`studentPlus` en `tests/helpers/plus-browser.mjs`, por Teacher OS). `page-transition-ui` comprueba la conservación
    de DOM/foco con el interruptor «Repasar sobre todo mis fallos» en vez del campo de nombre; `progress-ui` lee los
    puntos de `/api/account/progress` (con cuenta, el progreso es de la cuenta); `klaus-browser` espera a que se vaya
    el aviso de logro «primera respuesta» (solo sale con cuenta) antes de pulsar «Ocultar a Klaus».

## Plus mes a mes (Bizum manual), prueba de 3 días y aviso diario

- `server/plus-billing.ts` (fichero nuevo `plus-billing.json`, sincronizado como el resto de `*.json`): fecha de fin de Plus,
  pagos y prueba. Con fecha manda la fecha (al llegar vuelve a Free solo); sin fecha, el plan guardado de antes
  (las cuentas a las que ya se activó Plus a mano siguen igual, sin caducar).
- Teacher OS: «Pago recibido · +1 mes» (`POST /api/teacher/students/:id { payment: 'received' | 'undo' }`) suma 1 mes
  desde hoy o desde el fin actual; «Quitar Plus» lo corta ya; «Activar Plus sin fecha» = comportamiento anterior.
  `GET /api/teacher/plus`: suscriptores, ingreso mensual (pagando × 12,50 €), cobrado en el mes, caducan en 5 días
  y cuentas Free que chocaron hoy con el límite (candidatos a Plus).
- Alumno: `GET /api/plus/me`, `POST /api/plus/trial` (3 días, una vez por cuenta, 409 si se repite o ya tiene Plus).
- Aviso diario solo dentro de la web (`GET /api/daily` + `src/components/DailyNudge.tsx`): racha, misión, repasos
  pendientes, cupo Free y Plus que caduca. «Cerrar» lo oculta hasta el día siguiente. Sin push ni email.
- La tarjeta Plus ya no dice «Solicitar Plus»: botón «Escribir por WhatsApp» + instrucciones de Bizum (concepto = alias).
- Pruebas: `tests/plus-billing.test.ts`, caso nuevo en `tests/teacher-os.test.ts`, `tests/plus-month-browser.mjs`.
- `plus-teacher-browser`: la tarjeta se llama ahora «Plan · Plus» y el botón Activar/Quitar está en su propia fila;
  la prueba comprueba `[data-plan]` y `[data-plan-toggle]` por separado (mismo contrato: activar y quitar Plus).
- El aviso diario solo sale en portadas (`/`, `/mi`, `/curso`, `/juegos`, `/examenes`, `/ranking`, `/tablon`): en la
  práctica tapaba los controles de Klaus (lo detectó `klaus-embedded-browser`).

## Klaus con OpenRouter gratis de verdad (Schreibt, Redet, Unterricht) y fuera Bizum

- Diagnóstico real (`scripts/klaus-ai-live.mjs`, claves de `.env.openrouter`): con la lista de modelos anterior, a menudo
  NINGUNO respondía (2 con 429 de Google, uno colgado hasta el corte, otros con razonamiento obligatorio y respuesta
  vacía) y solo se probaban 3 → caía al modo práctica. Uno además devolvía texto basura que pasaba por «IA».
- Cambios en `OpenRouterFreeLlm`: se prueban todos los modelos disponibles (50 s de presupuesto, 22 s por intento),
  el último que funcionó va primero, respuesta vacía → reintento con razonamiento mínimo, 403/404 (región) → fuera 24 h,
  respuestas basura (`looksGarbled`) descartadas y el modelo castigado 30 min, motivo de cada fallo en el log (sin claves).
  Lista nueva medida con `scripts/free-models-bench.mjs` y refresco de modelos `:free` al arrancar y cada 6 h.
- `loadAiConfig`: una clave `sk-or-` basta para activar OpenRouter GRATIS aunque falte `KLAUS_LLM_PROVIDER`; se limpian
  comillas/espacios/«Bearer». `KLAUS_LLM_PROVIDER=mock` lo apaga. Expectativa cambiada en `tests/openrouter-free.test.ts`
  (antes: clave sola = mock). `/api/health` dice `klausAi.llm` y el motivo si está en modo sin IA.
- Bizum fuera de la web: la tarjeta Plus dice «escríbenos por WhatsApp y te decimos cómo pagar». Teacher OS: «Pago
  recibido» sin método. `plus-month-browser` comprueba que no aparece «Bizum».

## Reporte de alumno: «cofre negro» en práctica de Nebensätze

- Lo que pasó: en práctica salía la etiqueta «Prüfungsfrage · cofre negro», pero en práctica nunca se dan cofres
  (solo en bloques de clase con objetos, `room.blockItems`). El alumno escribió «das» en vez de «dass» → «Falsch» con
  un «Casi: compárala con…» donde no se veía la diferencia; luego la pregunta volvió como repaso (comportamiento
  previsto: los fallos se repiten una vez) y con «dass» se la dio por buena.
- Arreglo: en práctica la vista pública manda `unlock: false` (no se promete cofre); la nota «Casi» señala la palabra
  exacta («das» → «dass» + recordatorio de la conjunción). Cofres de clase, BlackCard y puntos sin tocar.
  Prueba: `tests/practice-cofre.test.ts`.

## Tablón en Teacher OS, progreso del curso por cuenta y pestañas con versión vieja

- Teacher OS → «Tablón» (`src/teacher/TablonAdmin.tsx`): todas las peticiones con su autor, filtros
  Pendientes/Hechas/Descartadas/Todas, «Marcar como solucionada», «En marcha», «Reabrir», «Descartar», respuesta
  pública y «Quitar del tablón» (nuevo `POST /api/tablon/admin/delete`, solo profesor). Prueba en `tests/tablon.test.ts`.
- Progreso del curso: antes se guardaba en `localStorage` con una sola clave por navegador (`dt:course:v1`), así que en
  un ordenador compartido todos veían el mismo porcentaje. Ahora con cuenta se guarda en el servidor
  (`server/course-progress.ts`, `DATA_DIR/course-progress.json`, fichero nuevo) y la caché local va por alias. Sin
  cuenta sigue local. Lo marcado antes en el navegador NO se asigna a nadie solo: el alumno ve «Eran míos: guardarlos /
  No eran míos». Pruebas: `tests/course-progress.test.ts`, `tests/tablon-progress-browser.mjs`.
- El Bizum que aún se veía venía de una pestaña abierta desde antes del despliegue (el JS del servidor ya no lo tenía).
  `src/version-watch.ts`: cada 5 min y al volver a la pestaña mira qué bundle sirve el servidor; si cambió, recarga en la
  siguiente navegación interna (nunca en medio de un ejercicio).

## Base técnica (auditoría) e «Invita a un amigo»

- **Invita a un amigo** (`server/referrals.ts`, `/invitar`, `/i/CODIGO`): cada cuenta tiene un código de 6 caracteres. El amigo lo aplica al crear la cuenta (o en las 48 h siguientes desde /invitar). Los **7 días de Plus para los dos se dan con la primera actividad real del amigo** (evento de progreso o uso de Klaus), no al registrarse. Antiabuso: no vale el propio código, uno por cuenta, solo cuentas nuevas (48 h), 3 altas con código por IP y día, quien invita gana como mucho 10 semanas, y el profesor puede **anular** desde Teacher OS → Resumen → «Invitaciones · amigos» (si estaba premiada, se restan los 7 días a los dos). Los días regalados se guardan como `bonuses` en `plus-billing.json`, no cuentan como ingresos; a una cuenta con Plus «sin fecha» no se le toca la fecha. Datos en `DATA_DIR/referrals.json` (fichero nuevo; nada existente cambia). Prueba: `tests/referrals.test.ts` y `tests/referral-browser.mjs`.
- **404 real**: rutas desconocidas responden 404 (con la app, que pinta «Página no encontrada»); archivos inexistentes, 404 sin HTML. La lista de rutas vive en `shared/routes.ts` (cliente y servidor): **cada ruta nueva se añade ahí**.
- **Título por página** desde `shared/routes.ts`. **robots.txt** y **sitemap.xml** los genera el servidor. **Manifest** + iconos PNG (`scripts/make-icons.mjs` los genera desde `public/favicon.svg`): la web se puede instalar.
- **Cabeceras**: CSP (scripts en línea permitidos por las presentaciones; Google Fonts y las dos APIs del diccionario como únicos orígenes externos), X-Frame-Options, HSTS, Permissions-Policy.
- **Inicio en móvil**: en pantallas ≤ 760 px (o táctiles ≤ 1100 px) el logo 3D se sustituye por la placa estática y three.js no se descarga (Lighthouse: ~7 s de CPU en un móvil medio). En escritorio, 3D como antes. Expectativa nueva de `lightHero()`; las pruebas del 3D usan escritorio.
- **/curso sin saltos**: el estado del plan Free del primer pintado sale de la caché de esa cuenta (o «sin cuenta»), así la tarjeta no empuja el camino al llegar la respuesta.
- **Aviso diario**: en /mi no se repite si dice lo mismo que la tarjeta «Misión de hoy»; en móvil la página reserva su hueco abajo. «×» de 44 px.
- Textos internos fuera («que nos pasaste», «Dictado: no configurado»), contraste del rojo sobre papel en /plus (AA), `role="img"` en el marcador de puntos, alumno nuevo sin «0 · 0 días · 0» ni «Sin nivel asignado».

## «Mein Alltag» (Lektion 8)

Presentación de clase escrita en el repositorio (`public/presentaciones/mein-alltag.html`, 20 diapositivas) con el mismo motor, estilos y controles que `unterwegs.html` (flip, reveal, step, quiz `mkQuiz`, builder, temporizador, notas, teclado). Entra en el catálogo con `node scripts/catalog-native.mjs`, que calcula su SHA-256 sin tocar las diez importadas.

Expectativas que cambian a propósito (hay una Lektion más; no se relajó ninguna prueba):
- `tests/course.test.ts`: orden `…, sprache-in-bewegung, mein-alltag, road-to-b1`; la nueva es la 8 y el simulacro la 9. Las Lektionen 1–7 conservan su número (el plan Free guarda por número las Lektionen abiertas).
- `tests/course.test.ts` · `courseOrder`: el catálogo ordenado termina en `mein-alltag`.
- `tests/presentations.test.ts` y `tests/teacher-os.test.ts`: «diez» presentaciones pasa a once. Los cinco PDF no cambian.

## Leseverstehen 001 · Alltag und Kommunikation (/examenes/lesen-001)

Simulacro de lectura A1–A2 (45 min, 25 Aufgaben, 25 puntos) con el mismo patrón que Hörverstehen 001 (práctica individual + sala de clase, clave solo en el servidor).
- Contenido: `server/lesen/content-001.ts`, copiado literal del documento del profesor (`server/lesen/spec-001.md`, sha256 comprobado). `tests/lesen.test.ts` verifica textos, preguntas, opciones y que la clave = Lösungsschlüssel y = «Respuesta correcta» de cada pregunta.
- Servidor: `server/lesen.ts` (`/api/lesen/exam|practice/check|mine|create|join|state|action`). Datos en `DATA_DIR/lesen.json` (fichero nuevo; no toca otros). Con cuenta, cada intento se guarda **una vez** (id de intento): reenviar o refrescar devuelve lo guardado.
- Progreso: el resultado entra como actividad `game: 'lesen'` (`ProgressLog.activity`). Por eso `GAMES_OK` en `server/progress.ts` incluye `lesen` (ampliación; los demás juegos no cambian). Teacher OS la muestra en la ficha del alumno (Aktivitäten) y «Mi espacio» en las últimas actividades.
- /examenes: el bloque 3 («Próximamente A2/B1») pasa a ser el Leseverstehen; los «Próximamente» se renumeran 4 y 5. Hörverstehen y el simulacro A1–A2 no cambian.
- Prueba de navegador: `tests/lesen-browser.mjs` (servidor propio con DATA_DIR temporal).

## «Deutsch ohne Grenzen · Einfach sprechen!» (Sprechtraining 01)

Presentación nativa de 75 minutos (`public/presentaciones/deutsch-ohne-grenzen.html`, 20 diapositivas) con el motor y los estilos de `unterwegs.html`. Las escenas son SVG originales dibujados en el propio HTML: no hay imágenes externas, APIs de IA ni red, salvo las fuentes y el renderer local de Klaus. Lo que anota el profesor (rúbrica y Fehlerwerkstatt) queda en el `localStorage` de su navegador. Se registra con `node scripts/catalog-native.mjs` (categoría Sprechen) y se enlaza como **sesión complementaria** dentro del paso «Ver» de la Lektion 8, mediante el campo `speaking` de `CourseUnit`. No crea una Lektion nueva ni cambia la numeración, los pasos o la progresión.

Expectativas que cambian a propósito (hay una presentación más; no se relajó ninguna prueba):
- `tests/presentations.test.ts` y `tests/teacher-os.test.ts`: de once a doce presentaciones. Los cinco PDF no cambian.
- `tests/course.test.ts` · `courseOrder`: el catálogo ordenado termina en `…, mein-alltag, deutsch-ohne-grenzen`.
- `tests/course.test.ts` · «cubre todas las presentaciones» y «número de unidad»: el curso enlaza las presentaciones mediante `presentation`, `review` y ahora también `speaking`. La regla sigue siendo la misma: toda entrada del catálogo tiene que estar enlazada desde una Lektion.
- Biblioteca de materiales: el catálogo admite `category` (opcional, validada en `parseCatalog`). `LIBRARY_TOPICS` suma la balda **Sprechen** (`/biblioteca#sprechen`), que filtra por categoría; Tema 1 se mantiene igual.
- Pruebas nuevas: `tests/deutsch-ohne-grenzen.test.ts` (contenido e integración) y `tests/deutsch-ohne-grenzen-browser.mjs` (navegador real).

## Prüfung A2 · Arbeit, Geld und Einkaufen (Hören 002 + Lesen 002, 1 h 45)

Examen nuevo en dos partes: primero `/examenes/horen-002` (Hörverstehen, 30 preguntas, 60 min) y después `/examenes/lesen-002` (Leseverstehen, 25 preguntas, 45 min). Usa los mismos motores que Hören 001 y Lesen 001: cada examen tiene su propio prefijo de API (`/api/horen-002/`, `/api/lesen-002/`), su propio fichero de datos (`horen-002.json`, `lesen-002.json`) y, en el caso de Hören, su propia carpeta de audio (`server/horen/audio-002`, que hay que versionar). Las claves, transcripciones y evidencias solo están en el servidor.
- Contenido: `server/horen/content-002.ts` y `server/lesen/content-002.ts`, generados del documento (`spec-002.md`, sha256 sobre LF comprobado).
- Cliente: `Horen.tsx` y `Lesen.tsx` reciben `exam="001" | "002"` (configuración por contexto). Al terminar Hören 002, la nota enlaza con Lesen 002. Los nombres de cada Teil salen de `cfg.teile`, así que ya no se pasan a minúsculas (también corrige el 001).
- /examenes: el bloque 4 pasa a ser este examen, con los dos pasos (Teil 1 y Teil 2), y cada uno tiene sus botones de práctica y de sala. El bloque 5 (B1) sigue en «Próximamente».
- Progreso: el resultado de Lesen 002 entra como actividad `game: 'lesen'`, igual que el 001.
- Pruebas nuevas: `tests/horen-002.test.ts` y `tests/lesen-002.test.ts`.

## Prüfung A2 · Reisen, Wohnen und Gesundheit (Hören 003 + Lesen 003, 1 h 45)

Segundo examen A2 en dos partes, un poco más difícil que el 002 y con el mismo formato: `/examenes/horen-003` (30 preguntas, 60 min) y luego `/examenes/lesen-003` (25 preguntas, 45 min). Tiene su propio prefijo de API (`/api/horen-003/`, `/api/lesen-003/`), sus ficheros de datos (`horen-003.json`, `lesen-003.json`) y su carpeta de audio (`server/horen/audio-003`, que hay que versionar).

Por qué es más difícil (en las preguntas, no en la gramática):
- Los planes cambian dentro del texto (andén, hora, fecha de mudanza, el musical que pasa a ser planetario).
- Casi todas las opciones falsas aparecen en el audio o en el texto. En el Teil 4 de Hören, las dos actividades que sobran (natación en club y correr) las mencionan otras personas como trampa.
- Las preguntas parafrasean el texto en lugar de copiarlo.
- Hay cuentas sencillas: el retraso (9:15 + 10 min), lo que falta por pagar (240 − 100), dos bicis y dos días (60 €) y lo gastado en el viaje (300 − 40).

Detalles:
- Contenido: `server/horen/content-003.ts` sale de `spec-003.md` con `python scripts/horen-build-content.py 003`. `server/lesen/content-003.ts` copia literalmente `server/lesen/spec-003.md` (sha256 sobre LF).
- Audio: `uv run --isolated --with edge-tts==7.3.1 python scripts/horen-audio-generate.py 003`. Con las duraciones reales, el cronograma suma exactamente 60 minutos sin avisos.
- Cliente: `HOREN_CFG['003']` enlaza al terminar con Lesen 003 y `LESEN_CFG['003']` lleva los nombres de los Teile. En /examenes, el bloque 5 es este examen; B1 «Próximamente» pasa a ser el bloque 6.
- Pruebas nuevas: `tests/horen-003.test.ts` y `tests/lesen-003.test.ts` (las del 002, más una que comprueba que ninguna pregunta ni texto se repite del 001 ni del 002).

## Prüfung A2 · Freizeit, Essen und Feste (Hören 004 con 15 textos cortos + Schreiben con Klaus, 1 h 45)

Petición del grupo: audios de menos de un minuto, pero más audios para que el examen dure lo mismo. Bloque 6 de /examenes: primero `/examenes/horen-004` (60 min) y después la escritura en `/escribir?tarea=a2-p004-nachricht` (45 min). B1 «Próximamente» pasa a ser el bloque 7.

Hörverstehen 004:
- 15 Teile con un solo texto cada uno: diálogos, un mensaje de buzón de voz, avisos por megafonía, radio, un monólogo. Cada texto dura entre 24 y 52 s y se oye dos veces. Hay 2 Aufgaben por Teil (30 en total): solo A/B/C y verdadero/falso, 4 de cada en R/F.
- Tiempos: 12 Teile de 4 min y 3 de 3 min (los avisos), más 3 de revisión = 60 min. Con las duraciones reales no sale ningún aviso. Unos 10 min de texto distinto (20 con la repetición).
- El motor no cambia: una pista por Teil, dos escuchas. `scripts/horen-build-content.py` ahora acepta N Teile (`parts`, `long` por examen); al reconstruir 001–003 el contenido sale igual.
- Contenido: `python scripts/horen-build-content.py 004` y audio: `uv run --isolated --with edge-tts==7.3.1 python scripts/horen-audio-generate.py 004` (`server/horen/audio-004`, que hay que versionar). API `/api/horen-004/`, datos `horen-004.json`.
- Al terminar, el Hören enlaza con la escritura (`HOREN_CFG['004'].next`).

Schreiben (Teil 2), dentro de Schreibt mit Klaus:
- Dos tareas nuevas en `WRITING_TASKS`: `a2-p004-nachricht` (mensaje a Ben, 20–35 palabras, ≈ 15 min) y `a2-p004-email` (respuesta a la invitación de Jonas, que es la fiesta del Teil 2 del Hören, 30–50 palabras, ≈ 30 min). Cada una tiene tres puntos.
- `exam` en la tarea: situación en alemán, estructura con frases para empezar (Anrede → Punkt 1–3 → Gruß) y la lista «Un texto bueno…». Tres comprobaciones se hacen solas: saludo y despedida, número de palabras y revisión de Klaus sin errores pendientes.
- `/escribir?tarea=<id>` abre esa tarea (con su borrador, si ya existe). Las dos Aufgaben se cambian desde la propia tarea; el texto se guarda antes de cambiar.
- Hace falta cuenta y Plus (es Schreibt). Sin IA o con la IA saturada corrige el modo básico: ahora detecta «weil/dass» + verbo en segunda posición con los verbos más frecuentes, no solo «weil ich bin».
- Revisión independiente sin clave: coinciden las 30 respuestas. Se corrigieron las pistas que se delataban entre preguntas (19/20, 9/10), la ambigüedad de «im Angebot», unas opciones que se adivinaban sin escuchar (28) y que la E-Mail chivara el día y la hora de la Aufgabe 3.
- Pruebas nuevas: `tests/horen-004.test.ts` y `tests/pruefung-004.test.ts`.

## «Business-Deutsch · Verkaufen wie ein Profi» (venta, A1–A2, 75 min)

Presentación nativa (`public/presentaciones/business-deutsch.html`, 20 diapositivas, minutaje continuo de 0 a 75 min) con el mismo motor que `deutsch-ohne-grenzen.html`. La primera versión («Kaufen und verkaufen») se rehízo desde el lado del vendedor. Los primeros 51 minutos cubren:
- vocabulario de venta con artículo;
- la escalera Merkmal → Vorteil (deshalb) → Nutzen → Imperativ con Sie;
- un breve de Komparativ y Superlativ;
- objeciones, roleplays, un pitch y una ronda de inversores.

Los últimos 24 minutos repasan el Tema 1: Akkusativ, Dativ, Perfekt, weil y Modalverben. La gramática de venta aparece como «Grammatik kurz» y remite a la Lektion 9 («Auf die Plätze!»), donde se ve a fondo. Para no repetir temario, no hay du/Sie, precios ni Reklamation (eso ya está en Bank y en Deutsch ohne Grenzen). Las escenas son SVG del propio HTML: no hay imágenes externas, IA, red ni audio. Se registra con `node scripts/catalog-native.mjs` (categoría Business, unidad 2) y se enlaza como sesión complementaria en «Ver» de la Lektion 2 (Auf der Bank), con el campo `business` de `CourseUnit`. No cambia la numeración, los pasos ni la progresión.

Expectativas que cambian a propósito (hay una presentación más; no se relajó ninguna prueba):
- `tests/presentations.test.ts` y `tests/teacher-os.test.ts`: de doce a trece presentaciones. Los cinco PDF no cambian.
- `tests/course.test.ts`: el curso enlaza presentaciones también mediante `business`. En `courseOrder`, `business-deutsch` va justo después de `bank`.
- Biblioteca: `LIBRARY_TOPICS` añade la balda **Negocios** (`/biblioteca#negocios`), que filtra por la categoría Business.
- Prueba nueva: `tests/business-deutsch.test.ts`. Comprueba los precios en letra, los artículos, las soluciones de los huecos y la Fehlerwerkstatt.
- Corrección: la diapositiva 14 («Unsere Schülerfirma») tenía un `</div>` de más que cerraba el `#deck` antes de tiempo. El motor solo veía 14 diapositivas (contador «/ 14»), así que las 15–20 no se podían alcanzar: inversores, pitch y los 24 minutos de repaso. Ahora una prueba exige que cada diapositiva abra y cierre sus `<div>`, en Business y en «Auf die Plätze!».

## «Auf die Plätze!» (Lektion 9: Imperativ → Komparativ und Superlativ, 75 min)

Presentación nativa (`public/presentaciones/auf-die-plaetze.html`, 20 diapositivas, minutaje continuo de 0 a 75 min) con el motor de las otras nativas: Espacio, R, W, H, N y F, con la ayuda de Klaus por diapositiva. Es una jornada de atletismo en un estadio de noche, con dos partes:
- Cierra A1 con el imperativo de la clase de Klaus `imp-01`.
- Abre A2 con el comparativo y el superlativo de `adj-01`.

Con esta Lektion, todas las clases de Klaus quedan enlazadas en el curso. Las tablas son las de Klaus: `IMP_TABLE` = `imp-g1` y las formas de `ADJ_TABLE` = `adj-g1`. Las frases del podio, de «so … wie» y del Videobeweis citan los resultados de `DISC`, y la prueba comprueba que no se contradicen. No comparte con los exámenes (Hören/Lesen 001 y 002, Road to B1) ninguna frase de 5 palabras ni apellidos: «Frau Berger», que sale en Hören 002, se cambió a Frau Hartmann. Los nombres de pila (Mia, Jonas, Ben…) son comunes y ya salen en otras clases y exámenes. Aquí solo aparecen en frases de atletismo, sin relación con ninguna pregunta. No usa red, IA, imágenes ni audio. Lo que se guarda (diapositiva, récords y marcador) va con el prefijo `adp:`.

Expectativas que cambian a propósito (hay una Lektion más; no se relajó ninguna prueba):
- `tests/course.test.ts`: orden `…, mein-alltag, auf-die-plaetze, road-to-b1`; la nueva es la 9 y el simulacro pasa a la 10. Las Lektionen 1–8 conservan su número (el plan Free guarda por número de unidad).
- `tests/course.test.ts` · `courseOrder`: el catálogo ordenado termina en `…, deutsch-ohne-grenzen, auf-die-plaetze`.
- `tests/presentations.test.ts` y `tests/teacher-os.test.ts`: de trece a catorce presentaciones. Los cinco PDF no cambian.
- `tests/business-deutsch.test.ts` y `tests/deutsch-ohne-grenzen.test.ts`: ya no comprueban que el curso tenga 9 Lektionen. Comprueban lo que querían decir: que esas sesiones complementarias no crean una Lektion propia.
- Prueba nueva: `tests/auf-die-plaetze.test.ts`.
