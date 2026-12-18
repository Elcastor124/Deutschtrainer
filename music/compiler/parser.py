"""MintScore → representación intermedia.

MintScore es una partitura en texto pensada para que la escriba y la lea un LLM: una línea por compás, una sección por
instrumento. La gramática completa está en music/README.md; este módulo es su implementación de referencia.

    python -m music.compiler validate music/compositions/pieza.txt
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from fractions import Fraction
from pathlib import Path

from .theory import Chord, note_to_midi, parse_chord

PITCHED = {'KEYS', 'BASS', 'LEAD', 'PAD', 'ARP', 'PLUCK'}
PERCUSSION = {'DRUMS', 'PERC'}
DRUM_NAMES = {'KICK', 'SNARE', 'GHOST', 'RIM', 'HAT', 'OHAT', 'SHAKER', 'CLAP', 'WOOD', 'TOM', 'RIDE'}
HEADER_KEYS = {'TITLE', 'BPM', 'KEY', 'TIME_SIGNATURE', 'SWING', 'HUMANIZE', 'COMPOSER', 'NOTES'}
# Velocidad con la que suena un golpe de batería si no se escribe «!vel»
DRUM_DEFAULT_VEL = {'KICK': 100, 'SNARE': 84, 'GHOST': 28, 'RIM': 72, 'HAT': 48, 'OHAT': 54, 'SHAKER': 34, 'CLAP': 70, 'WOOD': 50, 'TOM': 70, 'RIDE': 50}


class MintScoreError(Exception):
    """Errores de sintaxis o de estructura. Lleva todos los que se han encontrado, cada uno con su línea."""

    def __init__(self, problems: list[str]):
        self.problems = problems
        super().__init__('\n'.join(problems))


@dataclass
class NoteEvent:
    """Una nota o un acorde de un instrumento afinado. `beat` cuenta desde 0 dentro del compás."""
    bar: int
    beat: Fraction
    dur: Fraction
    pitches: tuple[int, ...]
    vel: int
    slide: bool = False        # «/»: llega deslizándose desde la nota anterior (portamento)
    tie: bool = False          # «~»: se liga con la misma nota al empezar el compás siguiente
    line: int = 0


@dataclass
class DrumHit:
    """Un golpe de percusión. `beat` cuenta desde 0 dentro del compás."""
    bar: int
    beat: Fraction
    name: str
    vel: int
    line: int = 0


@dataclass
class Track:
    name: str
    kind: str                                  # 'pitched' o 'perc'
    attrs: dict = field(default_factory=dict)  # inst=…, layer=…, vol=…, pan=…
    bars: dict = field(default_factory=dict)   # nº de compás → lista de eventos
    line: int = 0


@dataclass
class ChordSpan:
    bar: int
    beat: Fraction
    dur: Fraction
    chord: Chord


@dataclass
class Score:
    title: str = 'Sin título'
    bpm: float = 96.0
    key: str = ''
    beats: int = 4             # pulsos por compás
    beat_unit: int = 4
    swing: float = 0.5         # 0.5 = recto; 0.56 = la primera semicorchea de cada par dura el 56 %
    humanize: str = 'subtle'
    tracks: dict = field(default_factory=dict)
    harmony: list = field(default_factory=list)      # ChordSpan, ordenados
    sections: list = field(default_factory=list)     # (nombre, primer compás, último compás)
    n_bars: int = 0
    warnings: list = field(default_factory=list)

    def chord_at(self, bar: int, beat) -> Chord | None:
        found = None
        for c in self.harmony:
            if c.bar == bar and c.beat <= beat:
                found = c.chord
        return found

    def section(self, name: str) -> tuple[int, int]:
        for n, a, b in self.sections:
            if n.lower() == name.lower():
                return a, b
        raise KeyError(f'no hay ninguna sección «{name}» (hay: {", ".join(n for n, _, _ in self.sections) or "ninguna"})')


_BLOCK = re.compile(r'^\[([A-Za-z_][\w-]*)((?:\s+[\w-]+=[^\s\]]+)*)\s*\]$')
_BAR = re.compile(r'^(\d{1,4})(?:\s*-\s*(\d{1,4}))?\s*\|\s*(.*)$')
_PITCHED = re.compile(r'^(/?)([A-G][#b]{0,2}-?\d(?:\+[A-G][#b]{0,2}-?\d)*):([\d./]+)(?:@(\d{1,3}))?(~?)$')
_REST = re.compile(r'^R:([\d./]+)$')
_DRUM = re.compile(r'^([A-Z]+)@([\d./,]+)(?:!(\d{1,3}))?$')
_COPY = re.compile(r'^=\s*(\d{1,4})(?:\s*-\s*(\d{1,4}))?$')


def _frac(text: str) -> Fraction:
    """Duración o posición: decimal («0.75») o fracción («1/3» para tresillos)."""
    if not re.fullmatch(r'\d+(?:\.\d+)?(?:/\d+)?|\.\d+', text):
        raise ValueError(f'«{text}» no es un número de pulsos (ejemplos: 1, 0.5, 1.5, 1/3)')
    return Fraction(text)


def parse(text: str) -> Score:
    """Lee una partitura MintScore. Si algo no cuadra lanza MintScoreError con la lista completa de problemas."""
    score = Score()
    errors: list[str] = []
    block: str | None = None
    track: Track | None = None
    copies: list[tuple[Track, int, int, int]] = []          # (pista, compás destino, compás origen, línea)
    harmony_raw: dict[int, tuple[str, int]] = {}
    seen_header: set[str] = set()

    def err(line_no: int, msg: str) -> None:
        errors.append(f'línea {line_no}: {msg}')

    for line_no, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        mb = _BLOCK.match(line)
        if mb:
            name, attr_text = mb.group(1).upper(), mb.group(2)
            attrs = dict(a.split('=', 1) for a in attr_text.split())
            block = name
            if name in ('HARMONY', 'SECTIONS'):
                track = None
            elif name in PITCHED or name in PERCUSSION or attrs.get('type') in ('pitched', 'perc'):
                kind = attrs.get('type') or ('perc' if name in PERCUSSION else 'pitched')
                if name in score.tracks:
                    err(line_no, f'el bloque [{name}] ya estaba abierto más arriba (línea {score.tracks[name].line}); escribe cada instrumento una sola vez')
                track = score.tracks.setdefault(name, Track(name, kind, attrs, {}, line_no))
            else:
                err(line_no, f'no conozco el bloque [{name}]. Valen HARMONY, SECTIONS, {", ".join(sorted(PITCHED | PERCUSSION))}, o cualquier nombre con type=pitched o type=perc')
                block, track = None, None
            continue
        if block is None and ':' in line and not _BAR.match(line):
            key, value = (s.strip() for s in line.split(':', 1))
            key = key.upper()
            if key not in HEADER_KEYS:
                err(line_no, f'cabecera desconocida «{key}» (valen: {", ".join(sorted(HEADER_KEYS))})')
                continue
            if key in seen_header:
                err(line_no, f'la cabecera {key} está repetida')
            seen_header.add(key)
            try:
                if key == 'TITLE': score.title = value
                elif key == 'KEY': score.key = value
                elif key == 'HUMANIZE':
                    if value.lower() not in ('off', 'subtle', 'loose'): raise ValueError('HUMANIZE admite off, subtle o loose')
                    score.humanize = value.lower()
                elif key == 'BPM':
                    score.bpm = float(value)
                    if not 30 <= score.bpm <= 300: raise ValueError('BPM debe estar entre 30 y 300')
                elif key == 'TIME_SIGNATURE':
                    a, b = value.split('/')
                    score.beats, score.beat_unit = int(a), int(b)
                    if score.beat_unit != 4 or not 2 <= score.beats <= 7: raise ValueError('de momento solo compases de negra: 2/4 a 7/4')
                elif key == 'SWING':
                    score.swing = float(value.rstrip('%')) / 100
                    if not 0.5 <= score.swing <= 0.75: raise ValueError('SWING va de 50% (recto) a 75%')
            except ValueError as e:
                err(line_no, f'{key}: {e}')
            continue
        if block == 'SECTIONS':
            ms = re.match(r'^([\w\'’.-]+)\s*\|\s*(\d{1,4})\s*-\s*(\d{1,4})', line)
            if not ms:
                err(line_no, 'una sección se escribe «NOMBRE | 001-008»')
                continue
            a, b = int(ms.group(2)), int(ms.group(3))
            if a < 1 or b < a:
                err(line_no, f'el rango {a}-{b} no es válido')
                continue
            score.sections.append((ms.group(1), a, b))
            continue
        mbar = _BAR.match(line)
        if not mbar:
            err(line_no, f'no entiendo «{line[:60]}». Un compás se escribe «001 | …», un bloque «[KEYS]» y una cabecera «BPM: 92»')
            continue
        if block is None:
            err(line_no, 'este compás está fuera de un bloque: falta [HARMONY], [KEYS], [DRUMS]… antes')
            continue
        first, last = int(mbar.group(1)), int(mbar.group(2) or mbar.group(1))
        body = mbar.group(3).strip()
        if first < 1 or last < first:
            err(line_no, f'el rango de compases {first}-{last} no es válido (se cuenta desde 001)')
            continue
        if block == 'HARMONY':
            for bar in range(first, last + 1):
                if bar in harmony_raw:
                    err(line_no, f'el compás {bar:03d} de [HARMONY] ya estaba escrito en la línea {harmony_raw[bar][1]}')
                harmony_raw[bar] = (body, line_no)
            continue
        assert track is not None
        mc = _COPY.match(body)
        for i, bar in enumerate(range(first, last + 1)):
            if bar in track.bars:
                err(line_no, f'el compás {bar:03d} de [{track.name}] está escrito dos veces')
                continue
            if mc:
                a, b = int(mc.group(1)), int(mc.group(2) or mc.group(1))
                if b < a:
                    err(line_no, f'el rango copiado ={a}-{b} está al revés')
                    break
                track.bars[bar] = None
                copies.append((track, bar, a + i % (b - a + 1), line_no))
            else:
                track.bars[bar] = _parse_bar(track, bar, body, score.beats, line_no, err)

    # Copias «=NNN»: se resuelven al final, para que puedan apuntar hacia delante, y sin ciclos
    for _ in range(len(copies) + 1):
        pending = False
        for tr, dst, src, line_no in copies:
            if tr.bars.get(dst) is not None:
                continue
            got = tr.bars.get(src, 'missing')
            if got == 'missing':
                err(line_no, f'[{tr.name}] {dst:03d} copia el compás {src:03d}, que no está escrito')
                tr.bars[dst] = []
            elif got is None:
                pending = True
            else:
                tr.bars[dst] = [_moved(e, dst) for e in got]
        if not pending:
            break
    else:
        for tr, dst, src, line_no in copies:
            if tr.bars.get(dst) is None:
                err(line_no, f'[{tr.name}] {dst:03d} y {src:03d} se copian entre sí en círculo')
                tr.bars[dst] = []

    score.n_bars = max([b for t in score.tracks.values() for b in t.bars] + list(harmony_raw), default=0)
    for bar, (body, line_no) in sorted(harmony_raw.items()):
        _parse_harmony(score, bar, body, line_no, err)
    _check_ties(score, err)
    for name, a, b in score.sections:
        if b > score.n_bars:
            errors.append(f'la sección {name} llega al compás {b:03d}, pero la pieza acaba en el {score.n_bars:03d}')
    if not score.tracks:
        errors.append('la partitura no tiene ningún instrumento')
    if errors:
        raise MintScoreError(errors)
    return score


def _moved(e, bar: int):
    """Copia de un evento colocada en otro compás."""
    return NoteEvent(bar, e.beat, e.dur, e.pitches, e.vel, e.slide, e.tie, e.line) if isinstance(e, NoteEvent) else DrumHit(bar, e.beat, e.name, e.vel, e.line)


def _parse_bar(track: Track, bar: int, body: str, beats: int, line_no: int, err) -> list:
    """Un compás de un instrumento. En los afinados las duraciones tienen que sumar el compás entero."""
    where = f'[{track.name}] {bar:03d}'
    if body in ('', '-'):
        return []
    events: list = []
    if track.kind == 'perc':
        for tok in body.split():
            m = _DRUM.match(tok)
            if not m:
                hint = ' (en percusión «@» es la posición: KICK@1 SNARE@2!90; las notas con duración son para instrumentos afinados)' if ':' in tok else ''
                err(line_no, f'{where}: no entiendo el golpe «{tok}»{hint}')
                continue
            name, pos_text, vel_text = m.groups()
            if name not in DRUM_NAMES:
                err(line_no, f'{where}: «{name}» no es un sonido de la batería (hay: {", ".join(sorted(DRUM_NAMES))})')
                continue
            vel = int(vel_text) if vel_text else DRUM_DEFAULT_VEL[name]
            if not 1 <= vel <= 127:
                err(line_no, f'{where}: la velocidad de {tok} debe estar entre 1 y 127')
                continue
            for p in pos_text.split(','):
                try:
                    pos = _frac(p)
                except ValueError as e:
                    err(line_no, f'{where}: {e}')
                    continue
                if not 1 <= pos < 1 + beats:
                    err(line_no, f'{where}: {name}@{p} cae fuera del compás (los pulsos van de 1 a {beats}.99)')
                    continue
                events.append(DrumHit(bar, pos - 1, name, vel, line_no))
        events.sort(key=lambda h: (h.beat, h.name))
        return events
    at = Fraction(0)
    broken = False                      # con una nota ilegible no tiene sentido quejarse además de que el compás no suma
    for tok in body.split():
        mr = _REST.match(tok)
        mp = _PITCHED.match(tok)
        if not mr and not mp:
            hint = ' (en un instrumento afinado «@» es la velocidad y hace falta la duración: D3:1@80)' if '@' in tok and ':' not in tok else ''
            err(line_no, f'{where}: no entiendo «{tok}»{hint}. Nota: «D3+F3:1.5@74», silencio: «R:0.5»')
            broken = True
            continue
        try:
            dur = _frac((mr or mp).group(1 if mr else 3))
        except ValueError as e:
            err(line_no, f'{where}: {e}')
            continue
        if dur <= 0:
            err(line_no, f'{where}: la duración de «{tok}» tiene que ser mayor que cero')
            continue
        if mp:
            slide, names, _, vel_text, tie = mp.groups()
            try:
                pitches = tuple(sorted({note_to_midi(n) for n in names.split('+')}))
            except ValueError as e:
                err(line_no, f'{where}: {e}')
                at += dur
                continue
            vel = int(vel_text) if vel_text else int(track.attrs.get('vel', 76))
            if not 1 <= vel <= 127:
                err(line_no, f'{where}: la velocidad de «{tok}» debe estar entre 1 y 127')
            events.append(NoteEvent(bar, at, dur, pitches, max(1, min(127, vel)), bool(slide), bool(tie), line_no))
        at += dur
    if at != beats and not broken:
        falta = beats - at
        err(line_no, f'{where}: el compás suma {float(at):g} pulsos y deben ser {beats} ({"faltan" if falta > 0 else "sobran"} {float(abs(falta)):g})')
    return events


def _parse_harmony(score: Score, bar: int, body: str, line_no: int, err) -> None:
    parts = body.split()
    if not parts:
        err(line_no, f'[HARMONY] {bar:03d}: falta el acorde')
        return
    at = Fraction(0)
    for part in parts:
        symbol, _, dur_text = part.partition(':')
        try:
            dur = _frac(dur_text) if dur_text else Fraction(score.beats, len(parts))
            chord = parse_chord(symbol)
        except ValueError as e:
            err(line_no, f'[HARMONY] {bar:03d}: {e}')
            return
        score.harmony.append(ChordSpan(bar, at, dur, chord))
        at += dur
    if at != score.beats:
        err(line_no, f'[HARMONY] {bar:03d}: los acordes suman {float(at):g} pulsos y deben ser {score.beats}')


def _check_ties(score: Score, err) -> None:
    """Una ligadura «~» solo vale en la última nota del compás y pide las mismas notas al empezar el siguiente.
    El último compás puede ligar con el primero: la pieza es un bucle."""
    for tr in score.tracks.values():
        if tr.kind != 'pitched':
            continue
        for bar, events in tr.bars.items():
            for i, e in enumerate(events or []):
                if not e.tie:
                    continue
                if i != len(events) - 1:
                    err(e.line, f'[{tr.name}] {bar:03d}: la ligadura «~» solo puede ir en la última nota del compás')
                    continue
                nxt_bar = bar + 1 if bar < score.n_bars else 1
                nxt = tr.bars.get(nxt_bar) or []
                if not nxt or nxt[0].beat != 0 or nxt[0].pitches != e.pitches:
                    err(e.line, f'[{tr.name}] {bar:03d}: la ligadura «~» pide las mismas notas al empezar el compás {nxt_bar:03d}')


def load(path: str | Path) -> Score:
    return parse(Path(path).read_text(encoding='utf-8'))
