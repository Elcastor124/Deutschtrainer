"""Radiografía de un render: nivel y reparto por bandas de cada stem, y un espectrograma para mirarlo.

    python music/tests/inspect_render.py midnight_vocabulary_demo
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
BANDS = (('sub', 20, 60), ('grave', 60, 250), ('m-grave', 250, 800), ('medio', 800, 2500), ('presen', 2500, 6000), ('aire', 6000, 20000))


def read(path):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', str(path), '-f', 'f32le', '-ac', '2', '-ar', '44100', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(float)


def bands(x):
    mono = x.mean(axis=1)
    spec = np.abs(np.fft.rfft(mono * np.hanning(len(mono)))) ** 2
    fr = np.fft.rfftfreq(len(mono), 1 / 44100)
    total = spec[(fr >= 20) & (fr < 20000)].sum() + 1e-20
    return [10 * np.log10(spec[(fr >= a) & (fr < b)].sum() / total + 1e-12) for _, a, b in BANDS]


def main(name):
    print(f'{"":8}{"rms":>7}{"pico":>7}  ' + ''.join(f'{b[0]:>9}' for b in BANDS) + '   (dB respecto al total de cada pista)')
    files = [ROOT / 'renders' / f'{name}.wav'] + sorted((ROOT / 'stems' / name).glob('*.ogg'))
    for f in files:
        x = read(f)
        rms = 10 * np.log10((x ** 2).mean() + 1e-12)
        pk = 20 * np.log10(np.abs(x).max() + 1e-12)
        print(f'{f.stem[:7]:8}{rms:7.1f}{pk:7.1f}  ' + ''.join(f'{v:9.1f}' for v in bands(x)))
    png = ROOT / 'renders' / f'{name}_espectro.png'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-stream_loop', '1', '-i', str(files[0]), '-lavfi', 'showspectrumpic=s=1400x520:legend=1:scale=log:fscale=log:color=magma', str(png)], check=True)
    print(png)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'midnight_vocabulary_demo')
