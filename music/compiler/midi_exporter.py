"""Interpretación → archivo MIDI estándar (tipo 1, multipista), escrito a mano y sin dependencias.

El MIDI no suena: es la interpretación (qué nota, cuándo, con qué fuerza) para abrirla en un secuenciador o para que
otro sintetizador la toque. Lleva el swing y la humanización ya aplicados, el tempo, las secciones como marcadores y una
pista por instrumento. Incluye un lector mínimo para comprobar que lo escrito se puede volver a leer.

    python -m music.compiler midi music/compositions/pieza.txt
"""
from __future__ import annotations

import struct
from pathlib import Path

from .parser import Score
from .performance import Performance, PHit

PPQ = 480
# Programa General MIDI que más se parece a cada instrumento (solo orientativo: el sonido lo pone el sintetizador)
PROGRAM = {'KEYS': 4, 'BASS': 38, 'LEAD': 80, 'PAD': 89, 'ARP': 81, 'PLUCK': 46}
DRUM_NOTE = {'KICK': 36, 'SNARE': 38, 'GHOST': 38, 'RIM': 37, 'HAT': 42, 'OHAT': 46, 'SHAKER': 70, 'CLAP': 39, 'WOOD': 76, 'TOM': 45, 'RIDE': 51}


def _vlq(n: int) -> bytes:
    """Longitud variable del formato MIDI."""
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    return bytes(reversed(out))


def _track(events: list[tuple[int, bytes]]) -> bytes:
    """Eventos (tick absoluto, bytes) → trozo MTrk con tiempos relativos."""
    events = sorted(events, key=lambda e: (e[0], e[1][0] & 0xF0 == 0x90))   # en el mismo tick, primero los apagados
    data = bytearray()
    last = 0
    for tick, payload in events:
        data += _vlq(tick - last) + payload
        last = tick
    data += _vlq(0) + b'\xFF\x2F\x00'
    return b'MTrk' + struct.pack('>I', len(data)) + bytes(data)


def _meta(kind: int, payload: bytes) -> bytes:
    return bytes([0xFF, kind]) + _vlq(len(payload)) + payload


def to_midi(score: Score, perf: Performance) -> bytes:
    """Bytes de un .mid con la interpretación completa."""
    spb = 60.0 / perf.bpm
    tick = lambda seconds: max(0, round(seconds / spb * PPQ))
    conductor = [
        (0, _meta(0x03, score.title.encode('utf-8'))),
        (0, _meta(0x51, struct.pack('>I', round(60_000_000 / perf.bpm))[1:])),
        (0, _meta(0x58, bytes([perf.beats_per_bar, 2, 24, 8]))),
    ]
    for name, a, _ in score.sections:
        if perf.first_bar <= a < perf.first_bar + perf.n_bars:
            conductor.append(((a - perf.first_bar) * perf.beats_per_bar * PPQ, _meta(0x06, f'Sección {name}'.encode('utf-8'))))
    conductor.append((perf.n_bars * perf.beats_per_bar * PPQ, _meta(0x06, 'Fin del bucle'.encode('utf-8'))))
    chunks = [_track(conductor)]
    channel = 0
    for name, events in perf.tracks.items():
        if perf.kinds[name] == 'perc':
            ch = 9
        else:
            ch = channel
            channel += 1 if channel != 8 else 2      # el canal 10 (índice 9) es el de percusión
        ev: list[tuple[int, bytes]] = [(0, _meta(0x03, name.encode('utf-8')))]
        if perf.kinds[name] != 'perc':
            ev.append((0, bytes([0xC0 | ch, PROGRAM.get(name, 0)])))
            ev.append((0, bytes([0xB0 | ch, 7, 100])))                     # CC7 volumen
        for e in events:
            if isinstance(e, PHit):
                note, on, off = DRUM_NOTE.get(e.name, 37), tick(e.t), tick(e.t) + PPQ // 8
            else:
                note, on, off = e.pitch, tick(e.t), max(tick(e.t) + 1, tick(e.t + e.dur))
                if e.slide_from is not None:
                    ev.append((max(0, on - 1), bytes([0xB0 | ch, 65, 127])))  # CC65 portamento sí
                    ev.append((off, bytes([0xB0 | ch, 65, 0])))
            ev.append((on, bytes([0x90 | ch, note, e.vel])))
            ev.append((off, bytes([0x80 | ch, note, 0])))
        chunks.append(_track(ev))
    header = b'MThd' + struct.pack('>IHHH', 6, 1, len(chunks), PPQ)
    return header + b''.join(chunks)


def read_midi(data: bytes) -> dict:
    """Lector mínimo para verificar un archivo: formato, pulsos por negra, tempo y notas por pista."""
    if data[:4] != b'MThd':
        raise ValueError('no es un archivo MIDI')
    _, fmt, ntracks, ppq = struct.unpack('>IHHH', data[4:14])
    pos = 14
    info = {'format': fmt, 'ppq': ppq, 'tempo_bpm': None, 'tracks': []}
    for _ in range(ntracks):
        if data[pos:pos + 4] != b'MTrk':
            raise ValueError('falta un trozo MTrk')
        length = struct.unpack('>I', data[pos + 4:pos + 8])[0]
        chunk, pos = data[pos + 8:pos + 8 + length], pos + 8 + length
        i, tick, status, name, notes, open_notes, last_tick = 0, 0, 0, '', 0, 0, 0
        while i < len(chunk):
            delta = 0
            while True:
                b = chunk[i]; i += 1
                delta = (delta << 7) | (b & 0x7F)
                if not b & 0x80:
                    break
            tick += delta
            if chunk[i] == 0xFF:
                kind = chunk[i + 1]; i += 2
                n = 0
                while True:
                    b = chunk[i]; i += 1
                    n = (n << 7) | (b & 0x7F)
                    if not b & 0x80:
                        break
                payload, i = chunk[i:i + n], i + n
                if kind == 0x03: name = payload.decode('utf-8', 'replace')
                if kind == 0x51: info['tempo_bpm'] = round(60_000_000 / int.from_bytes(payload, 'big'), 3)
                continue
            if chunk[i] & 0x80:
                status = chunk[i]; i += 1
            hi = status & 0xF0
            if hi in (0x80, 0x90):
                vel = chunk[i + 1]; i += 2
                if hi == 0x90 and vel > 0:
                    notes += 1; open_notes += 1
                else:
                    open_notes -= 1
                last_tick = tick
            elif hi in (0xC0, 0xD0):
                i += 1
            else:
                i += 2
        info['tracks'].append({'name': name, 'notes': notes, 'unclosed': open_notes, 'last_tick': last_tick})
    return info


def write_midi(score: Score, perf: Performance, path: str | Path) -> dict:
    """Escribe el .mid y lo vuelve a leer: devuelve lo leído para poder compararlo con la partitura."""
    data = to_midi(score, perf)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_bytes(data)
    return read_midi(data)
