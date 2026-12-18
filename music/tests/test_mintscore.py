"""Pruebas del compilador MintScore: gramática, validador, swing, MIDI y la partitura del boceto.

    python -m pytest music/tests -q
"""
from fractions import Fraction
from pathlib import Path

import numpy as np
import pytest

from music.compiler import midi_exporter
from music.compiler.parser import MintScoreError, load, parse
from music.compiler.performance import perform, swing_warp
from music.compiler.theory import midi_to_note, note_to_midi, parse_chord
from music.compiler.validator import lint, validate_text

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / 'compositions' / 'midnight_vocabulary_demo.txt'
HEAD = 'TITLE: t\nBPM: 96\nTIME_SIGNATURE: 4/4\nSWING: 56%\n'


def errors_of(text: str) -> str:
    with pytest.raises(MintScoreError) as e:
        parse(text)
    return '\n'.join(e.value.problems)


# ───────── Notas y acordes ─────────
def test_notas():
    assert note_to_midi('C4') == 60 and note_to_midi('A4') == 69 and note_to_midi('F#3') == 54 and note_to_midi('Bb2') == 46
    assert midi_to_note(61) == 'C#4'
    with pytest.raises(ValueError):
        note_to_midi('H4')


@pytest.mark.parametrize('symbol, notes', [
    ('Dm9', 'D F A C E'), ('G13', 'G B D F A E'), ('Cmaj9', 'C E G B D'), ('Fmaj7#11', 'F A C E B'), ('A7#9', 'A C# E G C'),
    ('Em7b5', 'E G Bb D'), ('Bbmaj7', 'Bb D F A'), ('Ab13', 'Ab C Eb Gb Bb F'), ('C/E', 'C E G'), ('A7alt', 'A C# G Bb C F'),
])
def test_acordes(symbol, notes):
    want = {note_to_midi(n + '4') % 12 for n in notes.split()}
    assert parse_chord(symbol).tones == want


def test_acorde_admite_tensiones_y_rechaza_notas_ajenas():
    dm9 = parse_chord('Dm9')
    assert dm9.fits(note_to_midi('G4'))            # la 11.ª cabe en un menor
    assert not dm9.fits(note_to_midi('F#4'))       # la tercera mayor, no
    assert parse_chord('C/E').bass == 4
    with pytest.raises(ValueError):
        parse_chord('Dm9zz')


# ───────── Gramática ─────────
def test_partitura_minima():
    s = parse(HEAD + '[HARMONY]\n001 | Dm9\n[KEYS]\n001 | D3+F3+A3:2@74 R:0.5 F3+A3:1.5@65\n[DRUMS]\n001 | KICK@1 SNARE@2!90 HAT@1,1.5,2!40\n')
    assert s.n_bars == 1 and s.bpm == 96 and s.swing == 0.56
    keys = s.tracks['KEYS'].bars[1]
    assert [e.dur for e in keys] == [2, Fraction(3, 2)] and keys[0].pitches == (50, 53, 57) and keys[1].beat == Fraction(5, 2)
    drums = s.tracks['DRUMS'].bars[1]
    assert [(h.name, h.beat, h.vel) for h in drums if h.name != 'HAT'] == [('KICK', 0, 100), ('SNARE', 1, 90)]
    assert sum(h.name == 'HAT' for h in drums) == 3


def test_compas_incompleto_y_pasado():
    assert 'faltan 1' in errors_of(HEAD + '[KEYS]\n001 | D3:2@70 R:1\n')
    assert 'sobran 0.5' in errors_of(HEAD + '[KEYS]\n001 | D3:2@70 R:2.5\n')


def test_tresillos_suman_exacto():
    s = parse(HEAD + '[LEAD]\n001 | D5:1/3 E5:1/3 F5:1/3 R:3\n')
    assert sum(e.dur for e in s.tracks['LEAD'].bars[1]) == 1


def test_errores_de_sintaxis_con_su_linea():
    text = errors_of(HEAD + '[KEYS]\n001 | H3:1@70 R:3\n002 | D3:1@200 R:3\n003 | D3@70 R:4\n[TUBA]\n[DRUMS]\n001 | COWBELL@1 KICK@5 SNARE:1\n')
    assert 'línea 6' in text and '«H3:1@70»' in text and 'el compás suma' not in text.split('\n')[0]
    assert 'velocidad' in text
    assert '«@» es la velocidad' in text                     # nota sin duración en un instrumento afinado
    assert 'no conozco el bloque [TUBA]' in text
    assert 'COWBELL' in text and 'fuera del compás' in text and '«@» es la posición' in text


def test_arroba_es_velocidad_en_afinados_y_posicion_en_percusion():
    s = parse(HEAD + '[BASS]\n001 | D2:4@90\n[DRUMS]\n001 | KICK@2.5!70\n')
    assert s.tracks['BASS'].bars[1][0].vel == 90
    hit = s.tracks['DRUMS'].bars[1][0]
    assert hit.beat == Fraction(3, 2) and hit.vel == 70


def test_repeticion_de_compases_y_bloques():
    s = parse(HEAD + '[BASS]\n001 | D2:4@90\n002 | E2:4@80\n003 | =001\n004-007 | =001-002\n008-009 | G2:4@70\n')
    bars = s.tracks['BASS'].bars
    assert [bars[b][0].pitches[0] for b in range(1, 10)] == [38, 40, 38, 38, 40, 38, 40, 43, 43]
    assert bars[5][0].bar == 5
    assert 'no está escrito' in errors_of(HEAD + '[BASS]\n001 | =004\n')
    assert 'en círculo' in errors_of(HEAD + '[BASS]\n001 | =002\n002 | =001\n')
    assert 'dos veces' in errors_of(HEAD + '[BASS]\n001 | D2:4\n001 | E2:4\n')


def test_ligadura_pide_las_mismas_notas():
    ok = parse(HEAD + '[KEYS]\n001 | R:3.5 D3+F3:0.5@60~\n002 | D3+F3:1.5@60 R:2.5\n')
    notes = perform(ok).tracks['KEYS']
    assert len(notes) == 2 and all(abs(n.beats - 2.0) < 1e-9 for n in notes)     # un solo ataque de dos pulsos por voz
    assert 'ligadura' in errors_of(HEAD + '[KEYS]\n001 | R:3.5 D3+F3:0.5@60~\n002 | E3:4\n')


def test_secciones_y_armonia_partida():
    s = parse(HEAD + '[SECTIONS]\nA | 001-002\n[HARMONY]\n001 | Dm9\n002 | Em7b5:2 A7alt:2\n[BASS]\n001 | D2:4\n002 | E2:2 A2:2\n')
    assert s.section('a') == (1, 2)
    assert s.chord_at(2, 0).symbol == 'Em7b5' and s.chord_at(2, Fraction(5, 2)).symbol == 'A7alt'
    assert 'suman 3' in errors_of(HEAD + '[HARMONY]\n001 | Dm9:2 G13:1\n[BASS]\n001 | D2:4\n')
    assert 'llega al compás 009' in errors_of(HEAD + '[SECTIONS]\nA | 001-009\n[BASS]\n001 | D2:4\n')


# ───────── Avisos musicales ─────────
def test_avisos_armonicos():
    base = HEAD + '[HARMONY]\n001 | Dm9\n002 | G13\n'
    assert lint(parse(base + '[BASS]\n001 | D2:3.5@90 F#2:0.5@60\n002 | G2:4@90\n')) == []               # cromática que resuelve por semitono
    w = lint(parse(base + '[BASS]\n001 | D2:3.5@90 F#2:0.5@60\n002 | D3:4@90\n'))
    assert any('no la fundamental' in x for x in w) and any('no resuelve' in x for x in w)
    w = lint(parse(base + '[LEAD]\n001 | F#5:2@80 R:2\n002 | R:4\n'))
    assert any('no es nota ni tensión de Dm9' in x for x in w)
    w = lint(parse(base + '[KEYS]\n001 | D3+F#3+A3:4@70\n002 | R:4\n'))
    assert any('no cabe en Dm9' in x for x in w)


def test_validate_text_separa_errores_y_avisos():
    score, errors, warnings = validate_text(HEAD + '[BASS]\n001 | D2:3\n')
    assert score is None and errors and not warnings


# ───────── Swing ─────────
def test_swing_solo_mueve_las_semicorcheas_a_contratiempo():
    for beat in (0, 0.5, 1, 2.5, 3.5):
        assert swing_warp(beat, 0.56) == pytest.approx(beat)          # negras y corcheas no se mueven
    assert swing_warp(0.25, 0.56) == pytest.approx(0.28)              # la segunda semicorchea llega tarde
    assert swing_warp(2.75, 0.56) == pytest.approx(2.78)
    assert swing_warp(0.25, 0.5) == pytest.approx(0.25)               # 50 % = recto


def test_interpretacion_reproducible_y_dentro_del_bucle():
    score = load(DEMO)
    a, b = perform(score), perform(score)
    assert [(n.t, n.vel) for n in a.tracks['KEYS']] == [(n.t, n.vel) for n in b.tracks['KEYS']]
    assert a.duration == pytest.approx(16 * 4 * 60 / 92)
    for events in a.tracks.values():
        assert all(0 <= e.t < a.duration for e in events)


# ───────── La partitura del boceto ─────────
def test_boceto_valido_y_sin_avisos():
    score, errors, warnings = validate_text(DEMO.read_text(encoding='utf-8'))
    assert errors == [] and warnings == []
    assert score.n_bars == 16 and set(score.tracks) == {'KEYS', 'BASS', 'LEAD', 'PLUCK', 'ARP', 'PAD', 'DRUMS'}
    assert score.section('A') == (1, 8) and score.section('B') == (9, 16)


def test_el_bajo_toca_la_fundamental_en_cada_cambio_de_acorde():
    score = load(DEMO)
    for span in score.harmony:
        first = [e for e in score.tracks['BASS'].bars[span.bar] if e.beat == span.beat]
        assert first and first[0].pitches[0] % 12 == span.chord.bass, f'compás {span.bar}'


def test_seccion_suelta():
    perf = perform(load(DEMO), 9, 16)
    assert perf.n_bars == 8 and perf.first_bar == 9 and not perf.tracks['PLUCK']      # el pluck solo contesta en A
    assert perf.tracks['ARP']


# ───────── MIDI ─────────
def test_midi_ida_y_vuelta():
    score = load(DEMO)
    perf = perform(score)
    info = midi_exporter.read_midi(midi_exporter.to_midi(score, perf))
    assert info['format'] == 1 and info['ppq'] == 480 and info['tempo_bpm'] == pytest.approx(92)
    by_name = {t['name']: t for t in info['tracks']}
    for name, events in perf.tracks.items():
        assert by_name[name]['notes'] == len(events), name
        assert by_name[name]['unclosed'] == 0
        assert by_name[name]['last_tick'] <= (16 * 4 + 2) * 480


# ───────── Sonido: lo mínimo que se puede comprobar sin oír ─────────
def test_instrumentos_sin_clics_ni_nan():
    from music.compiler import synthesizer as syn
    for sig in (syn.rhodes(220.0, 0.5, 80), syn.bass(55.0, 0.5, 90), syn.lead(587.0, 0.5, 80, 523.0), syn.pluck(880.0, 0.25, 60), syn.kick(100), syn.snare(80), syn.hat(50), syn.rim(70)):
        assert np.isfinite(sig).all() and np.abs(sig).max() > 0.01
        assert abs(sig[0]) < 0.02 and abs(sig[-1]) < 1e-3                 # empiezan y acaban en silencio
    pad = syn.pad(220.0, 2.0, 50, 0.0, 41.7)
    assert pad.shape[1] == 2 and np.isfinite(pad).all() and abs(pad[0]).max() < 1e-3 and abs(pad[-1]).max() < 1e-3


def test_limitador_nunca_recorta_y_no_toca_lo_que_no_llega_al_techo():
    from music.compiler import mixer
    t = np.arange(44100) / 44100
    loud = np.stack([np.sin(2 * np.pi * 110 * t) * (0.3 + 1.4 * (t > 0.5)), np.sin(2 * np.pi * 220 * t) * 0.5], axis=1)
    out = mixer.limit(loud, -1.0)
    assert np.abs(out).max() <= mixer.db(-1.0) + 1e-9
    assert np.allclose(out[:8000], loud[:8000])
