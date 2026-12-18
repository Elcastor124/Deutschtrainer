"""Teoría mínima que comparten el parser, el validador y el sintetizador: nombres de nota y cifrado de acordes."""
from __future__ import annotations

import re
from dataclasses import dataclass, field

NOTE_PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
PC_NAME = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
_NOTE = re.compile(r'^([A-G])([#b]{0,2})(-?\d)$')
_CHORD = re.compile(r'^([A-G][#b]?)(.*?)(?:/([A-G][#b]?))?$')


def pitch_class(name: str) -> int:
    """'F#' → 6. Solo letra y alteración, sin octava."""
    pc = NOTE_PC[name[0]]
    for a in name[1:]:
        pc += 1 if a == '#' else -1
    return pc % 12


def note_to_midi(name: str) -> int:
    """'C4' → 60 (el Do central). Lanza ValueError si el nombre no es una nota."""
    m = _NOTE.match(name)
    if not m:
        raise ValueError(f'«{name}» no es una nota (ejemplos válidos: C4, F#3, Bb2)')
    letter, acc, octave = m.groups()
    midi = 12 * (int(octave) + 1) + NOTE_PC[letter] + acc.count('#') - acc.count('b')
    if not 0 <= midi <= 127:
        raise ValueError(f'«{name}» queda fuera del rango MIDI (0–127)')
    return midi


def midi_to_note(midi: int) -> str:
    return f'{PC_NAME[midi % 12]}{midi // 12 - 1}'


def midi_to_hz(midi: float) -> float:
    return 440.0 * 2.0 ** ((midi - 69) / 12.0)


@dataclass(frozen=True)
class Chord:
    """Un acorde cifrado ya entendido: qué notas lo forman y qué tensiones admite sin chocar."""
    symbol: str
    root: int                      # clase de altura de la fundamental (0 = Do)
    bass: int                      # la del bajo (distinta si el cifrado lleva «/X»)
    tones: frozenset = field(default_factory=frozenset)      # notas del acorde, incluidas las extensiones escritas
    tensions: frozenset = field(default_factory=frozenset)   # tensiones disponibles que dan color sin pedir resolución
    kind: str = 'maj'              # maj · min · dom · hdim · dim · sus

    def fits(self, pc: int) -> bool:
        return pc % 12 in self.tones or pc % 12 in self.tensions


def parse_chord(symbol: str) -> Chord:
    """Cifrado americano → acorde. Admite maj7/9/13, m7/9/11/13, 7/9/13, 6, 69, sus, dim, m7b5, aug, alt,
    alteraciones b5 #5 b9 #9 #11 b13, add9 y bajo con barra."""
    m = _CHORD.match(symbol.strip())
    if not m:
        raise ValueError(f'«{symbol}» no es un acorde')
    root_s, q, bass_s = m.groups()
    root = pitch_class(root_s)
    q0 = q
    iv: set[int] = {0}
    tens: set[int] = set()
    kind = 'maj'

    def take(*prefixes: str) -> bool:
        nonlocal q
        for p in sorted(prefixes, key=len, reverse=True):
            if q.startswith(p):
                q = q[len(p):]
                return True
        return False

    def number() -> int:
        nonlocal q
        n = re.match(r'^(13|11|9|7|69|6)', q)
        if not n:
            return 0
        q = q[n.end():]
        return int(n.group(1))

    if take('maj', 'Maj', 'M', 'Δ'):
        kind = 'maj'; iv |= {4, 7}
        n = number()
        if n >= 7: iv.add(11)
        if n >= 9: iv.add(2)
        if n == 13: iv.add(9)
        if n == 6: iv.add(9)
        if n == 69: iv |= {9, 2}
        tens |= {2, 6, 9}
    elif take('m7b5', 'ø'):
        kind = 'hdim'; iv |= {3, 6, 10}; tens |= {5, 8}
    elif take('dim7', 'o7'):
        kind = 'dim'; iv |= {3, 6, 9}; tens |= {2, 5, 8, 11}
    elif take('dim', 'o'):
        kind = 'dim'; iv |= {3, 6}; tens |= {9}
    elif take('min', 'm', '-'):
        kind = 'min'; iv |= {3, 7}
        if take('Maj7', 'maj7', 'M7'):
            iv.add(11); tens |= {2, 5, 9}
        else:
            n = number()
            if n in (7, 9, 11, 13): iv.add(10)
            if n in (9, 11, 13): iv.add(2)
            if n in (11, 13): iv.add(5)
            if n == 13: iv.add(9)
            if n == 6: iv.add(9)
            if n == 69: iv |= {9, 2}
            tens |= {2, 5, 9}
    elif take('aug', '+'):
        kind = 'dom'; iv |= {4, 8}
        if number() == 7: iv.add(10)
        tens |= {2, 6}
    elif take('sus2'):
        kind = 'sus'; iv |= {2, 7}; tens |= {9}
    else:
        n = number()
        if n in (7, 9, 11, 13):
            kind = 'dom'; iv |= {4, 7, 10}
            if n >= 9: iv.add(2)
            if n == 11: iv.add(5)
            if n == 13: iv.add(9)
            tens |= {2, 9, 6}
        else:
            kind = 'maj'; iv |= {4, 7}
            if n == 6: iv.add(9)
            if n == 69: iv |= {9, 2}
            tens |= {2, 9}
    if take('sus4', 'sus'):
        kind = 'sus'; iv.discard(4); iv.discard(3); iv.add(5); tens |= {2, 9}
    # Alteraciones y añadidos, en cualquier orden y con o sin paréntesis
    q = q.replace('(', '').replace(')', '').replace(',', '')
    while q:
        if take('alt'):
            iv -= {7, 2, 9}; iv |= {1, 3, 8}; tens |= {6}; tens -= {2, 9}
        elif take('b5'):   iv.discard(7); iv.add(6)
        elif take('#5'):   iv.discard(7); iv.add(8)
        elif take('b9'):   iv.discard(2); iv.add(1); tens.discard(2)
        elif take('#9'):   iv.add(3); tens.discard(2); tens |= {1, 8}
        elif take('#11'):  iv.add(6)
        elif take('b13'):  iv.add(8); tens.discard(9)
        elif take('add9', 'add2'): iv.add(2)
        elif take('add11', 'add4'): iv.add(5)
        elif take('add13', 'add6'): iv.add(9)
        else:
            raise ValueError(f'«{symbol}»: no entiendo «{q}» en el cifrado «{q0}»')
    # En un dominante alterado conviven la b9 y la #9, y la b13 con la #11
    if kind == 'dom' and iv & {1, 3, 8} and 2 not in iv:
        tens |= {1, 3, 6, 8} - {4}
    bass = pitch_class(bass_s) if bass_s else root
    to_pc = lambda s: frozenset((root + i) % 12 for i in s)
    return Chord(symbol.strip(), root, bass, to_pc(iv) | {bass}, to_pc(tens - iv), kind)
