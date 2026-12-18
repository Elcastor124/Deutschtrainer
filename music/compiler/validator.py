"""Validador de MintScore.

El parser ya rechaza lo que no se puede tocar (sintaxis, compases que no suman, notas imposibles). Aquí va lo musical:
avisos sobre notas que chocan con la armonía, cromatismos que no resuelven, registros fuera de sitio y huecos. Son avisos,
no errores: una disonancia puede ser justo lo que se busca, pero tiene que ser una decisión y no un descuido.

    python -m music.compiler validate music/compositions/pieza.txt
"""
from __future__ import annotations

from fractions import Fraction

from .parser import MintScoreError, NoteEvent, Score, parse
from .theory import midi_to_note

# Registro razonable de cada instrumento (MIDI). Fuera de él suena turbio o chillón.
RANGE = {'BASS': (28, 55), 'KEYS': (43, 84), 'PAD': (43, 84), 'LEAD': (57, 93), 'ARP': (60, 100), 'PLUCK': (60, 100)}
MELODIC = {'LEAD', 'ARP', 'PLUCK'}


def validate_text(text: str) -> tuple[Score | None, list[str], list[str]]:
    """Devuelve (partitura o None, errores, avisos)."""
    try:
        score = parse(text)
    except MintScoreError as e:
        return None, e.problems, []
    return score, [], lint(score)


def lint(score: Score) -> list[str]:
    """Avisos musicales de una partitura que ya es sintácticamente correcta."""
    warn: list[str] = []
    bars_with_notes = {b for t in score.tracks.values() if t.kind == 'pitched' for b, ev in t.bars.items() if ev}
    chord_bars = {c.bar for c in score.harmony}
    for bar in sorted(bars_with_notes - chord_bars):
        warn.append(f'compás {bar:03d}: hay notas pero [HARMONY] no dice qué acorde suena; no puedo comprobar la armonía')
    for bar in range(1, score.n_bars + 1):
        if not any((t.bars.get(bar)) for t in score.tracks.values()):
            warn.append(f'compás {bar:03d}: no toca nadie (¿silencio buscado?)')

    for tr in score.tracks.values():
        if tr.kind != 'pitched':
            continue
        lo, hi = RANGE.get(tr.name, (0, 127))
        flat = [e for bar in sorted(tr.bars) for e in (tr.bars[bar] or [])]
        for i, e in enumerate(flat):
            where = f'[{tr.name}] {e.bar:03d} pulso {float(e.beat) + 1:g}'
            for p in e.pitches:
                if not lo <= p <= hi:
                    warn.append(f'{where}: {midi_to_note(p)} se sale del registro habitual de {tr.name} ({midi_to_note(lo)}–{midi_to_note(hi)})')
            chord = _chord_for(score, e)
            if chord is None:
                continue
            if tr.name == 'BASS':
                # El bajo define el acorde: en el primer pulso y en cada cambio de acorde, fundamental (o el bajo cifrado)
                on_change = any(c.bar == e.bar and c.beat == e.beat for c in score.harmony)
                p = e.pitches[0] % 12
                if on_change and p != chord.bass:
                    if p in chord.tones:
                        warn.append(f'{where}: el bajo toca {midi_to_note(e.pitches[0])} sobre {chord.symbol}: es nota del acorde pero no la fundamental (inversión; cífrala como {chord.symbol}/{midi_to_note(e.pitches[0])[:-1]} si es a propósito)')
                    else:
                        warn.append(f'{where}: el bajo toca {midi_to_note(e.pitches[0])} sobre {chord.symbol} y no pertenece al acorde')
                elif not chord.fits(p) and not _resolves(flat, i):
                    warn.append(f'{where}: {midi_to_note(e.pitches[0])} es cromática sobre {chord.symbol} y no resuelve por grado conjunto')
            elif tr.name in MELODIC:
                for p in e.pitches:
                    if chord.fits(p):
                        continue
                    if e.dur >= 1:
                        warn.append(f'{where}: {midi_to_note(p)} dura {float(e.dur):g} pulsos y no es nota ni tensión de {chord.symbol}')
                    elif not _resolves(flat, i):
                        warn.append(f'{where}: {midi_to_note(p)} es cromática sobre {chord.symbol} y no resuelve por grado conjunto')
            else:   # teclado y pad: todo lo que suena a la vez tiene que caber en el acorde
                bad = [midi_to_note(p) for p in e.pitches if not chord.fits(p)]
                if bad:
                    warn.append(f'{where}: {", ".join(bad)} no cabe en {chord.symbol}')
                for a, b in zip(e.pitches, e.pitches[1:]):
                    if b - a == 1 and a < 52:    # por debajo de Mi3 una segunda menor ya no es color, es barro
                        warn.append(f'{where}: segunda menor {midi_to_note(a)}–{midi_to_note(b)} en registro grave: sonará sucia')
        # Saltos del solista: más de una décima seguida canta mal
        if tr.name == 'LEAD':
            for a, b in zip(flat, flat[1:]):
                if abs(b.pitches[-1] - a.pitches[-1]) > 16 and _gap(score, a, b) < 1:
                    warn.append(f'[LEAD] {b.bar:03d}: salto de {abs(b.pitches[-1] - a.pitches[-1])} semitonos desde {midi_to_note(a.pitches[-1])}')
    return warn


def _chord_for(score: Score, e: NoteEvent):
    """El acorde que rige una nota. Una anticipación (ligada, o la última corchea que no resuelve en su compás) se mide
    contra el acorde siguiente, que es el que de verdad está tocando."""
    if e.tie and e.dur <= 1:
        nxt = e.bar + 1 if e.bar < score.n_bars else 1
        return score.chord_at(nxt, Fraction(0)) or score.chord_at(e.bar, e.beat)
    return score.chord_at(e.bar, e.beat)


def _gap(score: Score, a: NoteEvent, b: NoteEvent) -> Fraction:
    """Pulsos de silencio entre el final de una nota y el principio de la siguiente."""
    return (b.bar - a.bar) * score.beats + b.beat - (a.beat + a.dur)


def _resolves(flat: list, i: int) -> bool:
    """Una nota de paso cromática está bien si la siguiente nota de la línea queda a un tono o menos."""
    if i + 1 >= len(flat):
        nxt = flat[0]       # la pieza es un bucle: la última nota resuelve en la primera
    else:
        nxt = flat[i + 1]
    return abs(nxt.pitches[-1] - flat[i].pitches[-1]) <= 2 or abs(nxt.pitches[0] - flat[i].pitches[0]) <= 2


def report(text: str) -> tuple[bool, str]:
    """Informe legible para la línea de comandos: (¿válida?, texto)."""
    score, errors, warnings = validate_text(text)
    if errors:
        return False, 'NO VÁLIDA · ' + f'{len(errors)} error(es)\n' + '\n'.join(f'  ✗ {e}' for e in errors)
    lines = [f'VÁLIDA · «{score.title}» · {score.n_bars} compases · {score.bpm:g} BPM · swing {score.swing * 100:g}% · {", ".join(score.tracks)}']
    if score.sections:
        lines.append('  secciones: ' + ' · '.join(f'{n} {a:03d}-{b:03d}' for n, a, b in score.sections))
    lines += [f'  ⚠ {w}' for w in warnings] or ['  sin avisos armónicos']
    return True, '\n'.join(lines)
