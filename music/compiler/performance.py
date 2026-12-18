"""De la partitura a la interpretación: tiempos reales en segundos con swing, ligaduras y humanización.

La partitura se escribe recta. El swing se aplica aquí, siempre sobre la rejilla de semicorcheas: en cada corchea, la
primera semicorchea se alarga hasta el porcentaje de SWING y la segunda se acorta. Lo que cae en corcheas no se mueve.
"""
from __future__ import annotations

import zlib
from dataclasses import dataclass
from fractions import Fraction

import numpy as np

from .parser import DrumHit, NoteEvent, Score

# Cómo toca cada músico: (desviación de tiempo en ms, desviación de velocidad, retraso fijo en ms).
# El bajo y el solista van un pelo por detrás del pulso (laid back); el bombo clava el tiempo.
FEEL = {
    'KEYS': (5.0, 4, 4.0), 'BASS': (3.0, 3, 7.0), 'LEAD': (5.0, 3, 9.0), 'PAD': (0.0, 0, 0.0), 'ARP': (4.0, 4, 2.0), 'PLUCK': (4.0, 4, 3.0),
    'KICK': (0.0, 2, 0.0), 'SNARE': (2.0, 3, 6.0), 'GHOST': (3.0, 4, 4.0), 'RIM': (2.0, 3, 6.0), 'HAT': (2.5, 4, 0.0), 'OHAT': (2.5, 3, 0.0),
    'SHAKER': (4.0, 4, 2.0), 'CLAP': (3.0, 3, 5.0), 'WOOD': (3.0, 4, 2.0), 'TOM': (2.0, 3, 0.0), 'RIDE': (2.5, 4, 0.0),
}
AMOUNT = {'off': 0.0, 'subtle': 1.0, 'loose': 1.8}


@dataclass
class PNote:
    """Una nota ya colocada en el tiempo."""
    t: float           # segundo en que empieza
    dur: float         # segundos que dura (sin la cola de relajación)
    pitch: int
    vel: int
    slide_from: int | None = None
    beat: float = 0.0  # pulso absoluto sin swing (para el MIDI y los análisis)
    beats: float = 0.0


@dataclass
class PHit:
    t: float
    name: str
    vel: int
    beat: float = 0.0


@dataclass
class Performance:
    bpm: float
    beats_per_bar: int
    n_bars: int
    first_bar: int
    duration: float                 # segundos del bucle
    tracks: dict                    # nombre → lista de PNote o PHit
    kinds: dict                     # nombre → 'pitched' | 'perc'
    attrs: dict

    @property
    def bar_seconds(self) -> float:
        return 60.0 / self.bpm * self.beats_per_bar


def swing_warp(beat: float, swing: float) -> float:
    """Posición en pulsos con el swing aplicado a la rejilla de semicorcheas."""
    cell = np.floor(beat / 0.5) * 0.5
    x = beat - cell
    return float(cell + (x * 2 * swing if x < 0.25 else 0.5 * swing + (x - 0.25) * 2 * (1 - swing)))


def _rng(*key) -> np.random.Generator:
    """Azar reproducible: el mismo compás suena igual en cada render y en cada vuelta del bucle."""
    return np.random.default_rng(zlib.crc32('|'.join(map(str, key)).encode()))


def perform(score: Score, first_bar: int = 1, last_bar: int | None = None) -> Performance:
    """Interpreta los compases [first_bar, last_bar]. La pieza es un bucle: lo que se liga o se anticipa al final vuelve
    al principio."""
    last_bar = last_bar or score.n_bars
    n = last_bar - first_bar + 1
    spb = 60.0 / score.bpm
    total_beats = n * score.beats
    amount = AMOUNT[score.humanize]
    tracks: dict = {}
    kinds: dict = {}
    attrs: dict = {}
    sec = lambda b: swing_warp(float(b), score.swing) * spb

    for tr in score.tracks.values():
        kinds[tr.name] = tr.kind
        attrs[tr.name] = tr.attrs
        out: list = []
        if tr.kind == 'perc':
            for bar in range(first_bar, last_bar + 1):
                for i, h in enumerate(tr.bars.get(bar) or []):
                    h: DrumHit
                    jit, dv, lag = FEEL.get(h.name, (2.0, 3, 0.0))
                    r = _rng(tr.name, h.name, bar, i)
                    beat = (bar - first_bar) * score.beats + h.beat
                    t = sec(beat) + (lag + r.normal(0, jit)) * amount / 1000
                    out.append(PHit(max(0.0, t), h.name, int(np.clip(h.vel + r.normal(0, dv) * amount, 1, 127)), float(beat)))
            out.sort(key=lambda h: h.t)
            tracks[tr.name] = out
            continue
        jit, dv, lag = FEEL.get(tr.name, (4.0, 3, 0.0))
        prev_pitch: int | None = None
        skip_first: set[int] = set()          # compases cuya primera nota ya suena ligada desde el anterior
        whole = first_bar == 1 and last_bar == score.n_bars
        if whole and (tr.bars.get(last_bar) or [None])[-1] is not None and tr.bars[last_bar][-1].tie:
            skip_first.add(1)                 # el último compás liga con el primero: la pieza es un bucle
        for bar in range(first_bar, last_bar + 1):
            events = tr.bars.get(bar) or []
            for i, e in enumerate(events):
                e: NoteEvent
                if i == 0 and bar in skip_first:
                    prev_pitch = e.pitches[-1]
                    continue
                dur: Fraction = e.dur
                if e.tie:                      # se suma la duración de la nota a la que se liga
                    nxt_bar = bar + 1 if bar < score.n_bars else 1
                    nxt = (tr.bars.get(nxt_bar) or [None])[0]
                    if nxt is not None and (first_bar <= nxt_bar <= last_bar):
                        dur += nxt.dur
                        skip_first.add(nxt_bar)
                r = _rng(tr.name, bar, i)
                beat = (bar - first_bar) * score.beats + e.beat
                shift = (lag + r.normal(0, jit)) * amount / 1000
                t0 = sec(beat) + shift
                t1 = sec(beat + dur) + shift
                vel = int(np.clip(e.vel + r.normal(0, dv) * amount, 1, 127))
                for k, p in enumerate(e.pitches):
                    # En un acorde las notas no caen a la vez: se despliegan de grave a agudo unos milisegundos
                    roll = k * 0.006 * amount if len(e.pitches) > 2 and tr.name == 'KEYS' else 0.0
                    out.append(PNote(max(0.0, t0 + roll), max(0.03, t1 - t0 - roll), p, vel, prev_pitch if e.slide else None, float(beat), float(dur)))
                prev_pitch = e.pitches[-1]
        out.sort(key=lambda x: x.t)
        tracks[tr.name] = out
    return Performance(score.bpm, score.beats, n, first_bar, total_beats * spb, tracks, kinds, attrs)
