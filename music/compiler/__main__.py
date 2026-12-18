"""Línea de comandos del compilador MintScore. Desde la raíz del repositorio:

    python -m music.compiler validate music/compositions/pieza.txt
    python -m music.compiler midi     music/compositions/pieza.txt
    python -m music.compiler render   music/compositions/pieza.txt [--section B | --bars 9-16] [--twice] [--stems]
    python -m music.compiler stems    music/compositions/pieza.txt
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np

from . import midi_exporter, mixer, synthesizer
from .parser import MintScoreError, Score, load
from .performance import perform
from .validator import lint, report

ROOT = Path(__file__).resolve().parents[1]


def _range(score: Score, args) -> tuple[int, int]:
    if getattr(args, 'section', None):
        return score.section(args.section)
    if getattr(args, 'bars', None):
        a, b = (int(x) for x in args.bars.split('-'))
        if not 1 <= a <= b <= score.n_bars:
            raise SystemExit(f'--bars {args.bars}: la pieza tiene {score.n_bars} compases')
        return a, b
    return 1, score.n_bars


def _name(path: str, args, a: int, b: int, score: Score) -> str:
    base = getattr(args, 'name', None) or Path(path).stem
    whole = a == 1 and b == score.n_bars
    return base if whole or getattr(args, 'name', None) else f'{base}_{a:03d}-{b:03d}'


def cmd_validate(args) -> int:
    ok, text = report(Path(args.file).read_text(encoding='utf-8'))
    print(text)
    return 0 if ok else 1


def cmd_midi(args) -> int:
    score = load(args.file)
    a, b = _range(score, args)
    out = Path(args.out) if args.out else ROOT / 'renders' / f'{_name(args.file, args, a, b, score)}.mid'
    info = midi_exporter.write_midi(score, perform(score, a, b), out)
    print(f'{out} · formato {info["format"]} · {info["ppq"]} pulsos por negra · {info["tempo_bpm"]} BPM')
    for t in info['tracks'][1:]:
        print(f'  {t["name"]:<6} {t["notes"]:>4} notas' + (f' · ¡{t["unclosed"]} sin cerrar!' if t['unclosed'] else ''))
    return 0


def build(score: Score, a: int, b: int, log=print) -> dict:
    """Compases [a, b] → máster y stems del bucle (ya recortados a una vuelta), con su análisis."""
    t0 = time.time()
    perf = perform(score, a, b)
    dry = synthesizer.render_tracks(perf, passes=2)
    log(f'  síntesis: {time.time() - t0:.1f} s')
    t1 = time.time()
    stems = mixer.mix_stems(perf, dry)
    n = int(round(perf.duration * mixer.SR))
    second = slice(n, 2 * n)
    mastered, gain = mixer.master(sum(stems.values()), second_pass=second)
    loop = mastered[second]
    # Los stems llevan la misma ganancia que el máster, sin su compresor ni su limitador: sumados dan la mezcla
    out_stems = {k: mixer.limit(v[second] * mixer.db(gain), -1.0) for k, v in stems.items()}
    log(f'  mezcla y máster: {time.time() - t1:.1f} s · ganancia del máster {gain:+.1f} dB')
    return {'perf': perf, 'loop': loop, 'stems': out_stems, 'gain_db': gain, 'analysis': mixer.analyze(loop)}


def cmd_render(args) -> int:
    score = load(args.file)
    warnings = lint(score)
    a, b = _range(score, args)
    name = _name(args.file, args, a, b, score)
    out = Path(args.out) if args.out else ROOT / 'renders'
    print(f'«{score.title}» · compases {a:03d}-{b:03d} · {score.bpm:g} BPM · {len(warnings)} aviso(s) armónico(s)')
    r = build(score, a, b)
    formats = [f.strip() for f in args.formats.split(',') if f.strip()]
    wav = out / f'{name}.wav'
    if not args.only_stems:
        mixer.write_wav(wav, r['loop'])
        for f in formats:
            if f != 'wav':
                mixer.encode(wav, out / f'{name}.{f}')
        if args.twice:                      # dos vueltas seguidas, para oír la costura del bucle
            twice = out / f'{name}_x2.wav'
            mixer.write_wav(twice, np.concatenate([r['loop'], r['loop']]))
            mixer.encode(twice, out / f'{name}_x2.mp3')
            twice.unlink()
        midi_exporter.write_midi(score, r['perf'], out / f'{name}.mid')
        print(f'  {wav} (+ {", ".join(f for f in formats if f != "wav")}, .mid)')
    if args.stems or args.only_stems:
        sdir = (Path(args.out) if args.out else ROOT / 'stems') / name
        for stem, x in r['stems'].items():
            w = sdir / f'{stem}.wav'
            mixer.write_wav(w, x)
            mixer.encode(w, sdir / f'{stem}.ogg')
            w.unlink()
        manifest = {'title': score.title, 'bpm': score.bpm, 'beats_per_bar': score.beats, 'bars': r['perf'].n_bars, 'first_bar': a, 'seconds': round(r['perf'].duration, 6),
                    'bar_seconds': round(r['perf'].bar_seconds, 6), 'stems': list(r['stems']), 'sections': [[n, x, y] for n, x, y in score.sections if a <= x and y <= b]}
        (sdir / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
        print(f'  stems en {sdir}: {", ".join(r["stems"])}')
    print(json.dumps(r['analysis'], ensure_ascii=False, indent=2))
    return 0


def cmd_web(args) -> int:
    """Bucle ya renderizado (WAV) → MP3 para la web, con medio segundo del final por delante y medio del principio por
    detrás. El MP3 mete un relleno de duración incierta al empezar; como lo que rodea al bucle es el propio bucle, el
    reproductor puede repetir de `pre` a `pre + loop` y la vuelta es exacta caiga donde caiga ese relleno."""
    import tempfile

    from scipy.io import wavfile
    sr, raw = wavfile.read(args.file)
    x = raw.astype(np.float64) / (32768.0 if raw.dtype == np.int16 else 1.0)
    pre = int(0.5 * sr)
    ext = np.concatenate([x[-pre:], x, x[:pre]])
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        w = Path(tmp) / 'web.wav'
        wavfile.write(str(w), sr, np.clip(ext * 32767, -32768, 32767).astype(np.int16))
        import subprocess
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(w), '-c:a', 'libmp3lame', '-q:a', '5', str(out / f'{args.name}.mp3')], check=True)
    manifest = {'title': args.title or args.name, 'src': f'{args.url.rstrip("/")}/{args.name}.mp3', 'pre': pre / sr, 'loop': len(x) / sr}
    (out / 'music.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'{out / (args.name + ".mp3")} · {(out / (args.name + ".mp3")).stat().st_size // 1024} KB · bucle de {manifest["loop"]:.3f} s desde {manifest["pre"]} s')
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog='python -m music.compiler', description='Compilador MintScore: partitura en texto → MIDI, audio y stems.')
    sub = ap.add_subparsers(dest='cmd', required=True)
    v = sub.add_parser('validate', help='comprueba la sintaxis, los compases y la armonía')
    v.add_argument('file'); v.set_defaults(fn=cmd_validate)
    m = sub.add_parser('midi', help='exporta el MIDI multipista')
    m.add_argument('file'); m.add_argument('-o', '--out'); m.add_argument('--section'); m.add_argument('--bars'); m.add_argument('--name'); m.set_defaults(fn=cmd_midi)
    for cmd, helptext in (('render', 'renderiza la pieza o una sección (WAV, MP3, OGG y MIDI)'), ('stems', 'exporta un stem por instrumento')):
        r = sub.add_parser(cmd, help=helptext)
        r.add_argument('file'); r.add_argument('--section', help='nombre de una sección de [SECTIONS]'); r.add_argument('--bars', help='rango de compases, p. ej. 9-16')
        r.add_argument('--out', help='carpeta de salida'); r.add_argument('--name', help='nombre de los archivos'); r.add_argument('--formats', default='wav,mp3,ogg')
        r.add_argument('--twice', action='store_true', help='añade un MP3 con el bucle dos veces seguidas'); r.add_argument('--stems', action='store_true', help='exporta también los stems')
        r.set_defaults(fn=cmd_render, only_stems=cmd == 'stems')
    w = sub.add_parser('web', help='prepara un bucle renderizado (WAV) para la web: MP3 con márgenes y music.json')
    w.add_argument('file', help='WAV del bucle, p. ej. music/renders/pieza.wav'); w.add_argument('--name', required=True); w.add_argument('--title')
    w.add_argument('--out', default='public/deck/music'); w.add_argument('--url', default='/deck/music'); w.set_defaults(fn=cmd_web)
    args = ap.parse_args(argv)
    try:
        return args.fn(args)
    except MintScoreError as e:
        print('NO VÁLIDA\n' + '\n'.join(f'  ✗ {p}' for p in e.problems), file=sys.stderr)
        return 1
    except KeyError as e:
        print(e.args[0], file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
