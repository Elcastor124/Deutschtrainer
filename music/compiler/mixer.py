"""Mezcla y masterización: efectos por instrumento, envíos de reverb, máster y exportación.

Todo se procesa sobre dos vueltas seguidas de la pieza y se entrega la segunda: así las colas de reverb y de eco del
final ya están sonando al principio y el bucle no tiene costura. Los moduladores lentos (chorus, wow, respiración del
pad) dan un número entero de ciclos por vuelta, por lo mismo.
"""
from __future__ import annotations

import re
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from scipy import ndimage, signal
from scipy.io import wavfile

from .performance import Performance
from .synthesizer import SR, TAU, _seed

# Qué pistas de la partitura forman cada stem que se exporta
STEMS = {'keys': ('KEYS',), 'bass': ('BASS',), 'lead': ('LEAD',), 'arp': ('ARP', 'PLUCK'), 'pads': ('PAD',), 'drums': ('DRUMS', 'PERC')}
# Nivel de cada stem mientras suena (RMS en dBFS, antes del máster). Es el balance de la mezcla.
LEVEL = {'drums': -21.0, 'bass': -22.0, 'keys': -21.5, 'pads': -28.5, 'lead': -24.0, 'arp': -29.0}
# Dentro de la batería: pico de cada grupo respecto al bombo
DRUM_PEAK = {'kick': 1.0, 'snare': 0.70, 'hats': 0.40, 'perc': 0.24}


def db(x: float) -> float:
    return 10 ** (x / 20)


def active_rms_db(x: np.ndarray, floor_db: float = -52.0) -> float:
    """RMS solo de los tramos en que el instrumento suena: un solista con silencios no sale «más flojo» por callar."""
    frame = SR // 20
    n = len(x) // frame
    if n == 0:
        return -120.0
    e = (x[:n * frame] ** 2).reshape(n, frame, -1).mean(axis=(1, 2))
    on = e > db(floor_db) ** 2
    return float(10 * np.log10(e[on].mean())) if on.any() else -120.0


# ───────────────────────── Filtros ─────────────────────────
def hp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, f, 'highpass', fs=SR, output='sos'), x, axis=0)


def lp(x, f, order=2):
    return signal.sosfilt(signal.butter(order, f, 'lowpass', fs=SR, output='sos'), x, axis=0)


def _biquad(x, b, a):
    return signal.lfilter(b / a[0], a / a[0], x, axis=0)


def peak(x, f, gain_db, q=1.0):
    """Campana (fórmulas de Robert Bristow-Johnson)."""
    A, w = 10 ** (gain_db / 40), TAU * f / SR
    al = np.sin(w) / (2 * q)
    return _biquad(x, np.array([1 + al * A, -2 * np.cos(w), 1 - al * A]), np.array([1 + al / A, -2 * np.cos(w), 1 - al / A]))


def shelf_hi(x, f, gain_db):
    A, w = 10 ** (gain_db / 40), TAU * f / SR
    al, c = np.sin(w) / 2 * np.sqrt(2), np.cos(w)
    b = np.array([A * ((A + 1) + (A - 1) * c + 2 * np.sqrt(A) * al), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - 2 * np.sqrt(A) * al)])
    a = np.array([(A + 1) - (A - 1) * c + 2 * np.sqrt(A) * al, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - 2 * np.sqrt(A) * al])
    return _biquad(x, b, a)


def shelf_lo(x, f, gain_db):
    A, w = 10 ** (gain_db / 40), TAU * f / SR
    al, c = np.sin(w) / 2 * np.sqrt(2), np.cos(w)
    b = np.array([A * ((A + 1) - (A - 1) * c + 2 * np.sqrt(A) * al), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - 2 * np.sqrt(A) * al)])
    a = np.array([(A + 1) + (A - 1) * c + 2 * np.sqrt(A) * al, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - 2 * np.sqrt(A) * al])
    return _biquad(x, b, a)


# ───────────────────────── Efectos ─────────────────────────
def saturate(x, drive=1.3):
    """Saturación suave de cinta: redondea los picos y añade armónicos sin recortar."""
    return np.tanh(x * drive) / np.tanh(drive)


def _periodic(rate_hz: float, loop: float) -> float:
    """La frecuencia más cercana que da un número entero de ciclos por vuelta del bucle."""
    return max(1, round(rate_hz * loop)) / loop


def chorus(x, loop, rate=0.55, depth_ms=2.6, base_ms=11.0, mix=0.35, voices=2):
    n = len(x)
    idx = np.arange(n, dtype=float)
    t = idx / SR
    rate = _periodic(rate, loop)
    out = x * (1 - mix * 0.4)
    for ch in (0, 1):
        for v in range(voices):
            d = (base_ms + v * 4.0 + depth_ms * np.sin(TAU * rate * (v + 1) * t + ch * np.pi / 2 + v * 2.1)) * SR / 1000
            out[:, ch] += mix / voices * np.interp(idx - d, idx, x[:, ch])
    return out


def wow(x, loop, cents=4.0, flutter_cents=0.9):
    """Wow y flutter de cinta: la afinación flota muy despacio y tiembla un poco. Igual para todos los stems melódicos."""
    n = len(x)
    idx = np.arange(n, dtype=float)
    t = idx / SR
    f1, f2 = _periodic(0.42, loop), _periodic(5.7, loop)
    a1 = (2 ** (cents / 1200) - 1) * SR / (TAU * f1)
    a2 = (2 ** (flutter_cents / 1200) - 1) * SR / (TAU * f2)
    d = a1 * (1 + np.sin(TAU * f1 * t)) + a2 * (1 + np.sin(TAU * f2 * t + 1.3)) + 0.35 * a1 * (1 + np.sin(TAU * 2 * f1 * t + 0.7))
    return np.stack([np.interp(idx - d, idx, x[:, ch]) for ch in (0, 1)], axis=1)


def tremolo(x, bpm, per_beat=1.5, depth=0.16):
    """El vaivén estéreo del piano eléctrico, a tempo."""
    m = np.sin(TAU * bpm / 60 * per_beat * np.arange(len(x)) / SR)
    return x * np.stack([1 + depth * m, 1 - depth * m], axis=1)


def delay(x, bpm, beats_l=0.75, beats_r=1.0, feedback=0.34, mix=0.26, tone=3200.0, taps=7):
    """Eco estéreo a tempo que va saltando de lado a lado; cada repetición vuelve más oscura."""
    n = len(x)
    wet = np.zeros_like(x)
    cur = x.mean(axis=1)
    at = 0.0
    for r in range(taps):
        at += (beats_l if r % 2 == 0 else beats_r) * 60 / bpm
        s = int(round(at * SR))
        if s >= n:
            break
        cur = lp(cur, tone, 1) * (1.0 if r == 0 else feedback)
        wet[s:, r % 2] += cur[:n - s]
        wet[s:, 1 - r % 2] += cur[:n - s] * 0.25
    return x + mix * wet


def make_ir(rt60: float, predelay_ms: float, bright: float, seed: str) -> np.ndarray:
    """Respuesta de impulso sintética: ruido estéreo que cae más deprisa en agudos, con primeras reflexiones."""
    n = int(rt60 * 1.2 * SR)
    t = np.arange(n) / SR
    noise = _seed('ir', seed).normal(0, 1, (n, 2))
    k = 6.91                                                # -60 dB
    low = lp(noise, 380) * np.exp(-k * t / (rt60 * 1.15))[:, None]
    mid = lp(hp(noise, 380), bright) * np.exp(-k * t / rt60)[:, None]
    high = hp(noise, bright) * np.exp(-k * t / (rt60 * 0.38))[:, None]
    ir = (0.75 * low + mid + 0.6 * high) * np.clip(t / 0.018, 0, 1)[:, None] ** 1.5
    r = _seed('er', seed)
    for ms, g in ((7.3, 0.9), (11.9, 0.75), (17.1, 0.7), (23.8, 0.55), (31.0, 0.5), (43.7, 0.4), (58.9, 0.3)):
        pan = r.uniform(0.15, 0.85)
        ir[int(ms * SR / 1000)] += np.array([g * (1 - pan), g * pan]) * np.sqrt((ir ** 2).sum()) * 0.12
    ir = np.concatenate([np.zeros((int(predelay_ms * SR / 1000), 2)), ir])
    return ir / np.sqrt((ir ** 2).sum() / 2)


_IR: dict = {}


def reverb(x, kind: str):
    if kind not in _IR:
        _IR[kind] = make_ir(0.42, 4, 5200, 'room') if kind == 'room' else make_ir(2.3, 26, 3600, 'hall')
    ir = _IR[kind]
    return np.stack([signal.fftconvolve(x[:, ch], ir[:, ch])[:len(x)] for ch in (0, 1)], axis=1)


def compress(x, thr_db=-18.0, ratio=2.0, attack=0.012, release=0.16, knee=6.0, makeup_db=0.0):
    """Compresor con codo suave. El detector mira el pico de los dos canales para no mover la imagen estéreo."""
    level = np.abs(x).max(axis=1) if x.ndim == 2 else np.abs(x)
    level = ndimage.maximum_filter1d(level, max(1, int(attack * SR)))
    a = np.exp(-1 / (release * SR))
    env = signal.lfilter([1 - a], [1, -a], level)
    over = 20 * np.log10(env + 1e-9) - thr_db
    slope = 1 - 1 / ratio
    gr = np.where(over <= -knee / 2, 0.0, np.where(over >= knee / 2, over * slope, slope * (over + knee / 2) ** 2 / (2 * knee)))
    s = np.exp(-1 / (0.02 * SR))
    gain = signal.lfilter([1 - s], [1, -s], 10 ** (-gr / 20)) * db(makeup_db)
    return x * (gain[:, None] if x.ndim == 2 else gain)


def duck(x, hit_times, depth_db=2.5, release=0.22):
    """El bombo abre un hueco pequeño en lo que suena sostenido: la mezcla «respira» con el ritmo."""
    imp = np.zeros(len(x))
    for t in hit_times:
        i = int(round(t * SR))
        if 0 <= i < len(imp):
            imp[i] = 1.0
    a = np.exp(-1 / (release * SR))
    env = np.clip(signal.lfilter([1.0], [1, -a], imp), 0, 1)
    env = ndimage.uniform_filter1d(env, int(0.008 * SR))
    return x * (1 - (1 - db(-depth_db)) * env)[:, None]


def limit(x, ceiling_db=-1.2, hold_ms=50.0, smooth_ms=10.0):
    """Limitador con anticipación: baja la ganancia antes de que llegue el pico, la sostiene un instante y la devuelve
    sin escalones. La reducción suavizada nunca es menor que la necesaria, así que no recorta."""
    c = db(ceiling_db)
    reduction = 1.0 - np.minimum(1.0, c / np.maximum(np.abs(x).max(axis=1), 1e-9))
    held = ndimage.maximum_filter1d(reduction, int(hold_ms * SR / 1000) | 1)
    smooth = ndimage.uniform_filter1d(held, int(smooth_ms * SR / 1000) | 1)
    return np.clip(x * (1.0 - smooth)[:, None], -c, c)


# ───────────────────────── Mezcla ─────────────────────────
def mix_stems(perf: Performance, dry: dict) -> dict:
    """Pistas en seco → stems procesados (dos vueltas de largo), ya en su nivel de mezcla."""
    loop, bpm = perf.duration, perf.bpm
    passes = len(next(iter(dry.values()))) / (loop * SR)
    kicks = [h.t + p * loop for p in range(int(round(passes))) for name, ev in perf.tracks.items() if perf.kinds[name] == 'perc' for h in ev if h.name == 'KICK']
    stems: dict = {}
    for stem, sources in STEMS.items():
        parts = {k: v for k, v in dry.items() if k.split(':')[0] in sources}
        if not parts or not any(np.any(v) for v in parts.values()):
            continue
        if stem == 'drums':
            groups: dict = {}
            for k, v in parts.items():
                g = k.split(':')[1]
                groups[g] = groups.get(g, 0) + v
            bus = np.zeros_like(next(iter(parts.values())))
            for g, v in groups.items():
                pkv = np.abs(v).max()
                if pkv == 0:
                    continue
                v = v / pkv * DRUM_PEAK[g]
                if g == 'kick':
                    v = shelf_lo(lp(hp(v, 28), 6500), 70, 1.5)
                elif g == 'snare':
                    v = hp(v, 150)
                    v = v + 0.20 * reverb(v, 'room') + 0.05 * reverb(hp(v, 400), 'hall')
                elif g == 'hats':
                    v = hp(v, 5000)
                    v = shelf_hi(v, 11000, -2.0) + 0.08 * reverb(v, 'room')
                else:
                    v = hp(v, 350)
                    v = v + 0.16 * reverb(v, 'room') + 0.06 * reverb(v, 'hall')
                bus += v
            x = saturate(compress(bus, -14, 2.2, 0.008, 0.12, makeup_db=1.0), 1.15)
        else:
            x = sum(parts.values())
            if stem == 'keys':
                x = tremolo(x, bpm, 1.5, 0.15)
                x = chorus(x, loop, 0.5, 2.2, 10, 0.30)
                x = saturate(x * 1.6, 1.2)
                x = lp(peak(peak(hp(x, 140), 320, -2.5, 0.9), 2400, 3.0, 0.8), 7500)
                x = x + 0.10 * reverb(x, 'room') + 0.14 * reverb(hp(x, 300), 'hall')
                x = duck(x, kicks, 1.2, 0.16)
            elif stem == 'bass':
                x = x.mean(axis=1, keepdims=True).repeat(2, axis=1)          # el bajo, al centro
                x = lp(hp(x, 34), 2400)
                x = peak(compress(x, -16, 3.0, 0.010, 0.14), 95, 1.5, 0.8)
                x = saturate(x, 1.25)
            elif stem == 'lead':
                x = x * np.array([1.10, 0.90])                               # un pelo a la izquierda
                x = chorus(x, loop, 0.7, 1.6, 9, 0.22)
                x = lp(hp(x, 320), 8000)
                x = delay(x, bpm, 0.75, 1.0, 0.34, 0.24, 2800)
                x = x + 0.20 * reverb(x, 'hall')
            elif stem == 'arp':
                x = x * np.array([0.82, 1.18])                               # y la respuesta, a la derecha
                x = lp(hp(x, 420), 7500)
                x = delay(x, bpm, 0.5, 0.75, 0.38, 0.32, 3600)
                x = x + 0.26 * reverb(x, 'hall')
            elif stem == 'pads':
                x = chorus(x, loop, 0.25, 4.5, 16, 0.5, 3)
                x = lp(hp(x, 250), 5200)
                x = 0.7 * x + 0.5 * reverb(x, 'hall')
                x = duck(x, kicks, 2.6, 0.24)
            if stem != 'bass':
                x = wow(x, loop, 4.0 if stem != 'pads' else 5.5)
        stems[stem] = x * db(LEVEL[stem] - active_rms_db(x))
    return stems


def master(mix: np.ndarray, target_lufs: float = -16.0, ceiling_db: float = -1.2, second_pass: slice | None = None) -> tuple[np.ndarray, float]:
    """Máster: pegamento, un toque de cinta, tono cálido, volumen objetivo y limitador. Devuelve (audio, ganancia en dB)."""
    x = hp(mix, 27)
    x = compress(x, -19, 1.7, 0.030, 0.28, 8.0)
    pk = np.abs(x).max()
    x = saturate(x / pk * 0.8, 1.05) * pk / 0.8                              # cinta: solo redondea lo más alto
    x = lp(shelf_hi(x, 8500, 1.5), 17500)
    part = x[second_pass] if second_pass else x
    gain = target_lufs - loudness(part)[0]
    x = limit(x * db(gain), ceiling_db)
    part = x[second_pass] if second_pass else x
    trim = target_lufs - loudness(part)[0]                                   # el limitador come algo: se compensa una vez
    if abs(trim) > 0.2:
        x = limit(x * db(trim), ceiling_db)
        gain += trim
    return x, gain


# ───────────────────────── Medición y archivos ─────────────────────────
def write_wav(path: str | Path, x: np.ndarray) -> None:
    """WAV de 16 bits con dither triangular (el ruido mínimo que evita la distorsión de cuantización)."""
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    r = _seed('dither', Path(path).name)
    d = (r.random(x.shape) - r.random(x.shape)) / 32768
    wavfile.write(str(path), SR, np.clip((x + d) * 32767, -32768, 32767).astype(np.int16))


def encode(wav: str | Path, out: str | Path) -> None:
    """WAV → MP3 u OGG con FFmpeg."""
    out = Path(out)
    codec = {'.mp3': ['-c:a', 'libmp3lame', '-q:a', '2'], '.ogg': ['-c:a', 'libvorbis', '-q:a', '5']}[out.suffix]
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(wav), *codec, str(out)], check=True)


def loudness(x: np.ndarray) -> tuple[float, float]:
    """(LUFS integrados, pico real en dBTP) medidos con el filtro ebur128 de FFmpeg (norma EBU R128)."""
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / 'm.wav'
        wavfile.write(str(p), SR, x.astype(np.float32))
        err = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(p), '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    tail = err[err.rfind('Summary:'):]
    i = re.search(r'I:\s+(-?[\d.]+) LUFS', tail)
    pk = re.search(r'Peak:\s+(-?[\d.]+) dBFS', tail)
    return (float(i.group(1)) if i else -70.0, float(pk.group(1)) if pk else 0.0)


def analyze(x: np.ndarray) -> dict:
    """Lo que no puedo oír, medido: volumen, picos, reparto por bandas, anchura estéreo y la costura del bucle."""
    lufs, tp = loudness(np.concatenate([x, x]))
    mono = x.mean(axis=1)
    spec = np.abs(np.fft.rfft(mono * np.hanning(len(mono)))) ** 2
    fr = np.fft.rfftfreq(len(mono), 1 / SR)
    total = spec[(fr >= 20) & (fr < 20000)].sum()
    bands = {name: float(spec[(fr >= a) & (fr < b)].sum() / total * 100) for name, a, b in (('sub 20-60', 20, 60), ('graves 60-250', 60, 250), ('medios-graves 250-800', 250, 800), ('medios 800-2,5k', 800, 2500), ('presencia 2,5k-6k', 2500, 6000), ('aire 6k-20k', 6000, 20000))}
    step = np.abs(np.diff(x, axis=0)).max(axis=1)
    seam = float(np.abs(x[0] - x[-1]).max())
    return {
        'segundos': round(len(x) / SR, 3), 'lufs': lufs, 'pico_real_dbtp': tp, 'pico_dbfs': round(float(20 * np.log10(np.abs(x).max() + 1e-12)), 2),
        'rms_dbfs': round(float(10 * np.log10((x ** 2).mean() + 1e-12)), 2), 'muestras_recortadas': int((np.abs(x) >= 0.999).sum()),
        'correlacion_estereo': round(float(np.corrcoef(x[:, 0], x[:, 1])[0, 1]), 3), 'bandas_%': {k: round(v, 1) for k, v in bands.items()},
        'costura': {'salto': round(seam, 5), 'salto_tipico_p99': round(float(np.percentile(step, 99)), 5), 'salto_maximo_en_la_pieza': round(float(step.max()), 5)},
    }
