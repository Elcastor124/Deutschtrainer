# Música de Deutschtrainer

Banda sonora original del Deutsch Deck y el sistema con el que se compone: una partitura en texto (**MintScore**), un
compilador en Python que la valida, la interpreta y la convierte en MIDI y en audio, y un sintetizador propio. No hay
samples ni soundfonts: todo lo que suena se calcula en `compiler/synthesizer.py`, así que no hay nada que licenciar.

Estado: **boceto de 16 compases** (`compositions/midnight_vocabulary_demo.txt`) para escuchar y decidir antes de
desarrollar la pieza completa (80–112 compases).

**En el juego** suena ya el boceto en bucle (`public/deck/music/`): un solo MP3, a volumen bajo y con un filtro suave que
baja todo menos los graves («como al otro lado de una pared»). Se enciende y se apaga con «Música: sí/no» en el inicio,
en el menú de la partida y en el proyector, y se recuerda. Las capas por estado del juego llegarán con la pieza completa.
El MP3 lleva medio segundo del final por delante y medio del principio por detrás: el relleno que el formato añade al
empezar no rompe el bucle, porque el reproductor repite de `pre` a `pre + loop` (ver `music.json`).

## Escuchar

Con el servidor de desarrollo en marcha: **http://localhost:5183/music/preview/** — reproductor con los seis stems
sincronizados, los estados del juego (los cambios entran en el compás siguiente), volumen y silencio que se recuerdan.
Sin servidor: `renders/midnight_vocabulary_demo_x2.mp3` (el bucle dos veces seguidas, para oír la costura).

## Comandos

Desde la raíz del repositorio. Hace falta Python 3.11+, NumPy, SciPy y FFmpeg en el PATH.

```
python -m music.compiler validate music/compositions/midnight_vocabulary_demo.txt      # sintaxis, compases y armonía
python -m music.compiler midi     music/compositions/midnight_vocabulary_demo.txt      # → renders/<nombre>.mid
python -m music.compiler render   music/compositions/midnight_vocabulary_demo.txt      # → renders/<nombre>.wav .mp3 .ogg .mid
python -m music.compiler render   …/pieza.txt --twice --stems                          # + bucle ×2 y un stem por instrumento
python -m music.compiler render   …/pieza.txt --section B                              # solo una sección (o --bars 9-16)
python -m music.compiler stems    …/pieza.txt                                          # solo los stems → stems/<nombre>/
python -m music.compiler web      music/renders/<nombre>.wav --name mitternachtsvokabeln  # → public/deck/music: MP3 del bucle + music.json para el juego
python -m pytest music/tests -q                                                        # pruebas del compilador
python music/tests/inspect_render.py <nombre>                                          # niveles y bandas por stem + espectrograma
```

Cada render imprime su análisis: LUFS integrados y pico real (medidos con `ebur128` de FFmpeg), muestras recortadas,
reparto de energía por bandas, correlación estéreo y el salto de la costura del bucle comparado con los saltos normales
de la pieza.

## El camino de una nota

```
MintScore (.txt) ─ parser.py ─→ partitura (Score)        errores de sintaxis con su línea
                 ─ validator.py → avisos armónicos        notas fuera del acorde, cromatismos sin resolver, registros
                 ─ performance.py → interpretación        segundos reales: swing, ligaduras, humanización reproducible
                 ─ midi_exporter.py → .mid multipista     tipo 1, 480 ppq, marcadores de sección; se relee para verificar
                 ─ synthesizer.py → pistas en seco        un instrumento por pista, dos vueltas seguidas
                 ─ mixer.py → stems → máster              efectos, envíos de reverb, compresión, cinta, limitador
                 ─ FFmpeg → .wav .mp3 .ogg
```

El MIDI no suena: es la interpretación (qué nota, cuándo, con qué fuerza). El sonido lo pone el sintetizador.

**Bucle sin costura.** La pieza se toca dos veces seguidas y se entrega la segunda vuelta: las colas de reverb y eco del
final ya están sonando al principio. Los moduladores lentos (chorus, wow de cinta, respiración del pad) dan un número
entero de ciclos por vuelta y el azar de la humanización se siembra por compás, así que las dos vueltas son idénticas.

## MintScore

Una línea por compás, un bloque por instrumento. Pensado para que un LLM lo escriba, lo lea y lo corrija sin
ambigüedades. Ejemplo:

```
TITLE: Mitternachtsvokabeln
BPM: 92
KEY: D minor
TIME_SIGNATURE: 4/4
SWING: 56%

[SECTIONS]
A | 001-008

[HARMONY]
001 | Dm9
002 | Em7b5:2 A7alt:2

[KEYS]
001 | F3+A3+C4+E4:1.5@72 R:1.25 F3+A3+C4+E4:0.75@56 R:0.5
002 | =001

[LEAD]
001 | R:0.5 D5:0.5@78 E5:0.25@74 /G5:0.75@84 E5:2@80

[DRUMS]
001 | KICK@1 KICK@2.5!86 RIM@2 RIM@4 HAT@1,2,3,4!50 HAT@1.5,2.5,3.5,4.5!32
```

### Gramática (EBNF)

```
partitura   = { comentario | cabecera } , { bloque } ;
comentario  = "#" , texto ;                         (* línea entera; no hay comentarios al final de una línea *)
cabecera    = CLAVE , ":" , valor ;                 (* TITLE BPM KEY TIME_SIGNATURE SWING HUMANIZE COMPOSER NOTES *)
bloque      = "[" , NOMBRE , { atributo } , "]" , { linea } ;
atributo    = palabra , "=" , valor ;               (* type=pitched|perc · inst=… · vel=… *)
linea       = compases , "|" , contenido ;
compases    = NNN | NNN , "-" , NNN ;               (* un compás o un rango; se cuenta desde 001 *)

contenido   = copia | armonia | afinado | percusion | seccion | "-" | vacío ;
copia       = "=" , NNN [ "-" , NNN ] ;             (* repite compases del mismo bloque; un rango se repite en mosaico *)

armonia     = acorde , { acorde } ;                 (* [HARMONY] *)
acorde      = CIFRADO [ ":" , pulsos ] ;            (* Dm9 · G13 · Bbmaj7#11 · A7alt · C/E. Sin «:» se reparten el compás *)

afinado     = evento , { evento } ;                 (* KEYS BASS LEAD PAD ARP PLUCK *)
evento      = silencio | nota ;
silencio    = "R:" , pulsos ;
nota        = [ "/" ] , altura , { "+" , altura } , ":" , pulsos , [ "@" , velocidad ] , [ "~" ] ;
altura      = LETRA , [ "#" | "b" ] , octava ;      (* C4 = Do central = MIDI 60 *)

percusion   = golpe , { golpe } ;                   (* DRUMS PERC *)
golpe       = SONIDO , "@" , posicion , { "," , posicion } , [ "!" , velocidad ] ;
                                                    (* KICK SNARE GHOST RIM HAT OHAT SHAKER CLAP WOOD TOM RIDE *)
seccion     = NOMBRE , "|" , NNN , "-" , NNN ;      (* [SECTIONS] *)

pulsos      = decimal | entero , "/" , entero ;     (* 1 · 0.5 · 1.5 · 1/3 (tresillo) *)
posicion    = pulsos ;                              (* de 1 a compás+0.99: el 1 es el primer pulso *)
velocidad   = 1 … 127 ;
```

### Reglas que resuelven las ambigüedades

- **`@` significa dos cosas, según el tipo de bloque, y el parser lo dice si te equivocas.** En un instrumento afinado
  es la **velocidad** (`D3:1@80`) y la duración es obligatoria. En percusión es la **posición** dentro del compás
  (`KICK@2.5`) y la velocidad va con `!` (`SNARE@2!90`). Un golpe no tiene duración.
- **Los afinados se escriben seguidos, la percusión por posiciones.** En `[KEYS]`, `[BASS]`… los eventos van uno detrás
  de otro y sus duraciones tienen que **sumar el compás exacto** (los silencios `R:` cuentan). En `[DRUMS]` cada golpe
  dice dónde cae y el orden da igual.
- **El swing no se escribe.** La partitura va recta; `SWING` se aplica al interpretar, siempre sobre la rejilla de
  **semicorcheas**: en cada corchea la primera semicorchea se alarga hasta ese porcentaje. Lo que cae en negras y
  corcheas no se mueve. 50 % es recto.
- **Fracciones exactas.** Las duraciones se suman como fracciones: tres `1/3` son exactamente un pulso.
- **`/` delante de una nota** la hace llegar deslizándose desde la anterior (portamento del solista).
- **`~` detrás de la última nota del compás** la liga con las mismas notas al empezar el siguiente: suena un solo
  ataque. Sirve para adelantar un acorde una corchea. El último compás puede ligar con el primero, porque es un bucle.
- **Un compás sin escribir es silencio** para ese instrumento. `-` lo dice a propósito.
- **`=NNN` copia**, también hacia delante; un rango (`005-008 | =001-002`) se repite en mosaico. Copiarse en círculo es
  un error.
- **`[HARMONY]` es la verdad armónica.** El validador mide cada nota contra el acorde que suena en su pulso (una nota
  ligada que anticipa el compás siguiente se mide contra el acorde siguiente).

### Lo que comprueba el validador

Errores (no se puede tocar): sintaxis, cabeceras desconocidas, notas que no existen, velocidades fuera de 1–127,
compases que no suman, golpes fuera del compás, sonidos de batería inexistentes, compases duplicados, copias a compases
que no existen o en círculo, ligaduras sin continuación, secciones más largas que la pieza.

Avisos (se puede tocar, pero que sea a propósito): el bajo no toca la fundamental en un cambio de acorde, una nota
larga del solista no es nota ni tensión del acorde, un cromatismo no resuelve por grado conjunto, una nota del teclado
o del pad no cabe en el acorde, segundas menores por debajo de Mi3, notas fuera del registro del instrumento, saltos
del solista de más de una décima, compases con notas pero sin acorde, compases en los que no toca nadie.

### Reservado para la pieza completa (aún no implementado)

Sintaxis ya decidida, para no romper partituras cuando llegue:

- **Variaciones al copiar**: `008 | =004 ~vel-10 ~oct+1 ~drop:LAST` (transformaciones sobre el compás copiado).
- **Patrones con nombre**: `[PATTERN groove_a DRUMS]` y `001-004 | groove_a`.
- **Automatización**: bloque `[AUTOMATION]` con `001-008 | KEYS.cutoff 0.4>0.8` (rampa lineal entre compases).
- **Control MIDI**: `CC74=96@3` dentro de un compás afinado (se exporta al MIDI y lo lee el sintetizador).
- **Capas adaptativas**: atributo de bloque `layer=idle|question|combo|boss|victory` para decidir en la partitura qué
  estado del juego enciende cada instrumento.
- **Cambio de instrumento**: atributo `inst=` por bloque (ya se lee) y `INST=nombre@compás` a mitad de pieza.

## Instrumentos y mezcla

| Stem | Pistas | Cómo suena | Tratamiento |
|---|---|---|---|
| `keys` | KEYS | piano eléctrico FM: el cuerpo «gruñe» más cuanto más fuerte, púa metálica en el ataque | vaivén estéreo a tempo, chorus, saturación, sala + hall, cede 1 dB al bombo |
| `bass` | BASS | sierra aditiva con filtro que se cierra y subgrave limpio | mono al centro, compresión, saturación |
| `lead` | LEAD | triángulo + sierra suave, vibrato tardío, portamento | chorus, eco a negra con puntillo que salta de lado, hall |
| `arp` | ARP, PLUCK | cuerda punteada: los agudos se apagan antes | eco a corchea, hall, a la derecha |
| `pads` | PAD | tres sierras desafinadas, ataque lento, filtro que respira | ensemble, mucho hall, cede 2,6 dB al bombo |
| `drums` | DRUMS | bombo cálido, caja seca, aro, platos, shaker y madera, todo sintetizado | bombo sin reverb, sala corta en caja y platos, compresión de pegamento |

Los stems melódicos comparten un **wow y flutter** de cinta (la afinación flota ±4 cents): es el toque psicodélico.
El máster lleva compresión suave, saturación de cinta, **−16 LUFS** y limitador con techo en **−1,2 dBTP**. Los stems
se exportan con la misma ganancia que el máster pero sin su compresor ni su limitador: sumados dan la mezcla.

## Pendiente de decidir antes de integrar en el juego

1. **Cómo suena en la web.** Los stems decodificados ocupan segundos × 44 100 × 2 canales × 4 bytes: una pieza de
   4 minutos son ~85 MB por stem en la memoria del móvil, más de 400 MB con cinco. Opciones: tocar la partitura
   compilada en vivo con Web Audio (encaja con el motor de sonido del juego, que no usa archivos) o enviar menos stems,
   más cortos y en mono.
2. **En clase.** Veinte móviles sonando sin sincronizar son ruido: por defecto, música solo en el proyector y en
   partidas en solitario; en una sala, los móviles de los alumnos empiezan con la música apagada.
3. **Formato del bucle.** El MP3 añade relleno al principio y rompe el bucle exacto; el OGG no, pero hay que probarlo
   en iPhone antes de darlo por bueno.
