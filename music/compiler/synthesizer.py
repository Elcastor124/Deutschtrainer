"""Sintetizador propio: cada instrumento se calcula con NumPy, sin samples ni soundfonts.

Nada de ondas de diente de sierra «a pelo» (crean aliasing): los timbres se construyen sumando parciales, cada uno con su
propia envolvente, o con síntesis FM. Así el filtro que se abre y se cierra es parte del sonido y no hay nada que
licenciar: todo lo que suena sale de este archivo.

Cada instrumento devuelve su pista en seco y en estéreo; los efectos y la mezcla van en mixer.py.
"""
from __future__ import annotations

import zlib

import numpy as np
from scipy import signal

from .performance import Performance, PHit, PNote
from .theory import midi_to_hz

SR = 44100
TAU = 2 * np.pi


def _seed(*key) -> np.random.Generator:
    return np.random.default_rng(zlib.crc32('|'.join(map(str, key)).encode()))


def _gate(t: np.ndarray, dur: float, release: float) -> np.ndarray:
    """1 mientras la nota está pulsada y una caída exponencial al soltarla."""
    return np.where(t < dur, 1.0, np.exp(-(t - dur) / release))


def _fade_out(x: np.ndarray, ms: float = 6.0) -> np.ndarray:
    n = min(len(x), int(SR * ms / 1000))
    if n > 1:
        x[-n:] *= np.linspace(1.0, 0.0, n)
    return x


def _add(buf: np.ndarray, sig: np.ndarray, t: float, pan: float = 0.0, gain: float = 1.0) -> None:
    """Suma una nota en su sitio. Si `sig` es mono se coloca con `pan` (-1 izquierda … 1 derecha, ley de potencia constante)."""
    i = int(round(t * SR))
    if i >= len(buf) or i < 0:
        return
    n = min(len(sig), len(buf) - i)
    if sig.ndim == 1:
        a = (pan + 1) * np.pi / 4
        buf[i:i + n, 0] += sig[:n] * np.cos(a) * gain
        buf[i:i + n, 1] += sig[:n] * np.sin(a) * gain
    else:
        buf[i:i + n] += sig[:n] * gain


# ───────────────────────── Teclado eléctrico (FM, tipo Rhodes) ─────────────────────────
def rhodes(f: float, dur: float, vel: int) -> np.ndarray:
    """Dos operadores: el cuerpo, que «gruñe» más cuanto más fuerte se toca, y la púa metálica del ataque."""
    v = vel / 127
    n = int((dur + 0.40) * SR)
    t = np.arange(n) / SR
    pitch = 69 + 12 * np.log2(f / 440)
    tau = float(np.clip(2.8 * 2 ** (-(pitch - 50) / 18), 0.45, 4.5))          # las graves sostienen más
    amp = (1 - np.exp(-t / 0.0035)) * np.exp(-t / tau) * _gate(t, dur, 0.075)
    bark = (0.55 + 2.6 * v ** 1.6) * (0.30 + 0.70 * np.exp(-t / 0.38))
    ratio = 14.0 if f * 14 < 14000 else 7.0
    tine = (0.22 + 0.75 * v) * np.exp(-t / 0.045) * float(np.clip(1.5 - f / 800, 0.12, 1.0))
    ph = TAU * f * t
    x = np.sin(ph + bark * np.sin(ph) + tine * np.sin(ratio * ph))
    x += 0.10 * np.sin(2 * ph + 0.5 * bark * np.sin(ph)) * np.exp(-t / (tau * 0.45))
    x += (0.05 + 0.16 * v) * np.sin(4 * ph + 0.8 * np.sin(ph)) * np.exp(-t / 0.22)   # la campanita del ataque
    return _fade_out(x * amp * (0.22 + 0.78 * v ** 1.25))


# ───────────────────────── Bajo analógico (sierra aditiva con filtro que se cierra) ─────────────────────────
def bass(f: float, dur: float, vel: int) -> np.ndarray:
    v = vel / 127
    n = int((dur + 0.12) * SR)
    t = np.arange(n) / SR
    k = np.arange(1, int(min(36, 7000 // f)) + 1)[:, None]
    fc = 250 + 170 * v + (520 + 1700 * v) * np.exp(-t / 0.16)                 # el filtro se abre con el ataque y se cierra
    lp = 1 / np.sqrt(1 + (k * f / fc) ** 4)
    res = 1 + 0.8 * np.exp(-((k * f - fc) / (0.32 * fc)) ** 2)              # un poco de resonancia en el corte
    x = (np.sin(TAU * k * f * t) / k * lp * res).sum(axis=0) * 0.62
    x += 0.55 * np.sin(TAU * f * t)                                           # subgrave limpio
    env = (1 - np.exp(-t / 0.006)) * (0.58 + 0.42 * np.exp(-t / 0.55)) * _gate(t, dur, 0.045)
    return _fade_out(np.tanh(1.6 * x * env * (0.40 + 0.60 * v)))


# ───────────────────────── Solista (triángulo + sierra suave, vibrato y portamento) ─────────────────────────
def lead(f: float, dur: float, vel: int, slide_from: float | None = None) -> np.ndarray:
    v = vel / 127
    n = int((dur + 0.30) * SR)
    t = np.arange(n) / SR
    fcurve = np.full(n, f)
    if slide_from:
        fcurve = f * (slide_from / f) ** np.exp(-t / 0.055)                   # llega deslizándose desde la nota anterior
    vib = np.sin(TAU * 5.2 * t) * np.clip((t - 0.17) / 0.28, 0, 1)            # el vibrato entra tarde, como un cantante
    fcurve = fcurve * 2 ** (vib * 13 / 1200)
    ph = TAU * np.cumsum(fcurve) / SR
    kk = np.arange(1, int(min(14, 9000 // f)) + 1)
    k = kk[:, None]
    fc = 1400 + 3600 * v + 1200 * np.exp(-t / 0.11)
    saw = (np.sin(k * ph) / k / np.sqrt(1 + (k * f / fc) ** 4)).sum(axis=0)
    odd = kk[kk % 2 == 1][:, None]
    tri = (np.sin(odd * ph) * np.where(((odd - 1) // 2) % 2 == 0, 1.0, -1.0) / odd ** 2).sum(axis=0)
    env = (1 - np.exp(-t / 0.022)) * (0.70 + 0.30 * np.exp(-t / 0.32)) * _gate(t, dur, 0.11)
    return _fade_out((0.50 * tri + 0.50 * saw) * env * (0.35 + 0.65 * v))


# ───────────────────────── Pluck (los agudos se apagan antes, como una cuerda punteada) ─────────────────────────
def pluck(f: float, dur: float, vel: int) -> np.ndarray:
    v = vel / 127
    n = int((max(dur, 0.12) + 0.75) * SR)
    t = np.arange(n) / SR
    k = np.arange(1, int(min(12, 9000 // f)) + 1)[:, None]
    tau = (0.24 + 0.34 * v) / k ** 0.95
    x = (np.sin(TAU * k * f * t + 0.3 * k) / k * np.exp(-t / tau)).sum(axis=0)
    env = (1 - np.exp(-t / 0.002)) * _gate(t, max(dur, 0.12) + 0.25, 0.14)
    return _fade_out(x * env * (0.30 + 0.70 * v))


# ───────────────────────── Pad (tres sierras desafinadas, ataque lento, filtro que respira) ─────────────────────────
def pad(f: float, dur: float, vel: int, t0: float, loop: float) -> np.ndarray:
    """Devuelve estéreo. `t0` es el segundo absoluto en que empieza y `loop` la duración del bucle: el filtro respira con
    un ciclo que encaja exacto en el bucle, para que la vuelta no se note."""
    v = vel / 127
    attack, release = min(0.9, dur * 0.5), 1.5
    n = int((dur + release) * SR)
    t = np.arange(n) / SR
    env = np.where(t < attack, 0.5 - 0.5 * np.cos(np.pi * t / attack), 1.0) * np.where(t < dur, 1.0, 0.5 + 0.5 * np.cos(np.pi * np.clip((t - dur) / release, 0, 1)))
    cycles = max(1, round(loop / 11.0))                                       # un respiro cada ~11 s
    breath = np.sin(TAU * cycles * (t0 + t) / loop + f * 0.013)
    fc = 950 + 420 * breath + 500 * v
    out = np.zeros((n, 2))
    r = _seed('pad', round(f, 2))
    for cents, pan in ((-9.0, -0.75), (0.0, 0.0), (8.0, 0.75)):
        fd = f * 2 ** (cents / 1200)
        k = np.arange(1, int(min(10, 4200 // fd)) + 1)[:, None]
        x = (np.sin(TAU * k * fd * t + r.uniform(0, TAU, (len(k), 1))) / k / np.sqrt(1 + (k * fd / fc) ** 4)).sum(axis=0)
        drift = pan + 0.2 * np.sin(TAU * cycles * 2 * (t0 + t) / loop + cents)  # las voces se pasean despacio
        a = (np.clip(drift, -1, 1) + 1) * np.pi / 4
        out[:, 0] += x * np.cos(a)
        out[:, 1] += x * np.sin(a)
    return out * (env * (0.30 + 0.70 * v))[:, None] * 0.5


# ───────────────────────── Batería ─────────────────────────
_SOS = {}


def _band(x: np.ndarray, lo: float | None, hi: float | None, order: int = 2) -> np.ndarray:
    key = (lo, hi, order)
    if key not in _SOS:
        if lo and hi:
            _SOS[key] = signal.butter(order, [lo, hi], 'bandpass', fs=SR, output='sos')
        elif lo:
            _SOS[key] = signal.butter(order, lo, 'highpass', fs=SR, output='sos')
        else:
            _SOS[key] = signal.butter(order, hi, 'lowpass', fs=SR, output='sos')
    return signal.sosfilt(_SOS[key], x)


def kick(vel: int, var: int = 0) -> np.ndarray:
    v = vel / 127
    n = int(0.42 * SR)
    t = np.arange(n) / SR
    f = 47 + (70 + 60 * v) * np.exp(-t / 0.030)                               # el tono cae de golpe: eso es el «pum»
    x = np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / 0.15) * (1 - np.exp(-t / 0.0012))
    click = _band(_seed('kick', var).normal(0, 1, n), None, 2600) * np.exp(-t / 0.004) * (1 - np.exp(-t / 0.0003)) * 0.22 * v
    return _fade_out(np.tanh(1.6 * (x + click)) * (0.45 + 0.55 * v), 20)


def snare(vel: int, var: int = 0) -> np.ndarray:
    """Caja suave y seca: dos modos del parche y un soplo de bordones."""
    v = vel / 127
    n = int(0.24 * SR)
    t = np.arange(n) / SR
    body = (np.sin(TAU * 188 * t) + 0.6 * np.sin(TAU * 331 * t)) * np.exp(-t / 0.055)
    wires = _band(_seed('snare', var).normal(0, 1, n), 1400, 5200 + 2600 * v) * np.exp(-t / (0.050 + 0.050 * v))
    return _fade_out((0.55 * body + 0.95 * wires) * (1 - np.exp(-t / 0.001)) * (0.25 + 0.75 * v ** 1.2))


def rim(vel: int, var: int = 0) -> np.ndarray:
    """Golpe de aro: madera corta y seca."""
    v = vel / 127
    n = int(0.11 * SR)
    t = np.arange(n) / SR
    x = np.sin(TAU * 432 * t) * np.exp(-t / 0.020) + 0.7 * np.sin(TAU * 1190 * t) * np.exp(-t / 0.012) + 0.45 * np.sin(TAU * 1760 * t) * np.exp(-t / 0.008)
    x += _band(_seed('rim', var).normal(0, 1, n), 2200, None) * np.exp(-t / 0.0025) * 0.5
    return _fade_out(x * (1 - np.exp(-t / 0.0003)) * (0.30 + 0.70 * v) * 0.7)


def hat(vel: int, var: int = 0, open_: bool = False) -> np.ndarray:
    v = vel / 127
    n = int((0.42 if open_ else 0.11) * SR)
    t = np.arange(n) / SR
    noise = _band(_seed('hat', var, open_).normal(0, 1, n), 6200 + 1400 * v, None, 3)
    metal = sum(np.sin(TAU * fq * t + i) for i, fq in enumerate((5170.0, 6290.0, 7425.0, 8865.0, 10140.0, 12350.0))) * 0.10   # brillo metálico inarmónico
    tau = 0.16 if open_ else 0.013 + 0.022 * v
    return _fade_out((noise + metal) * np.exp(-t / tau) * (1 - np.exp(-t / 0.0008)) * (0.18 + 0.82 * v ** 1.4) * 0.55)


def shaker(vel: int, var: int = 0) -> np.ndarray:
    v = vel / 127
    n = int(0.12 * SR)
    t = np.arange(n) / SR
    x = _band(_seed('shaker', var).normal(0, 1, n), 4200, 9500)
    return _fade_out(x * (1 - np.exp(-t / 0.010)) * np.exp(-t / 0.032) * (0.25 + 0.75 * v) * 0.6)


def wood(vel: int, var: int = 0) -> np.ndarray:
    v = vel / 127
    n = int(0.14 * SR)
    t = np.arange(n) / SR
    f = 540 + 60 * np.exp(-t / 0.01) + 18 * (var % 3)
    return _fade_out(np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / 0.035) * (1 - np.exp(-t / 0.0008)) * (0.3 + 0.7 * v) * 0.6)


def clap(vel: int, var: int = 0) -> np.ndarray:
    v = vel / 127
    n = int(0.22 * SR)
    t = np.arange(n) / SR
    x = _band(_seed('clap', var).normal(0, 1, n), 900, 3600)
    env = sum(np.exp(-np.abs(t - d) / 0.004) for d in (0.0, 0.011, 0.023)) + 0.9 * np.exp(-np.clip(t - 0.023, 0, None) / 0.060) * (t > 0.023)
    return _fade_out(x * env * (0.3 + 0.7 * v) * 0.4)


def tom(vel: int, var: int = 0) -> np.ndarray:
    v = vel / 127
    n = int(0.32 * SR)
    t = np.arange(n) / SR
    f = 110 + 50 * np.exp(-t / 0.04)
    return _fade_out(np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / 0.12) * (1 - np.exp(-t / 0.001)) * (0.3 + 0.7 * v))


def ride(vel: int, var: int = 0) -> np.ndarray:
    v = vel / 127
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    x = _band(_seed('ride', var).normal(0, 1, n), 5000, 11000) * 0.5 + 0.3 * np.sin(TAU * 4180 * t) + 0.2 * np.sin(TAU * 5650 * t)
    return _fade_out(x * np.exp(-t / 0.20) * (1 - np.exp(-t / 0.001)) * (0.2 + 0.8 * v) * 0.35)


# Sonido → (función, grupo de mezcla, panorama). El bombo va aparte para que la reverb no lo embarre.
KIT = {
    'KICK': (kick, 'kick', 0.0), 'SNARE': (snare, 'snare', 0.04), 'GHOST': (snare, 'snare', 0.04), 'RIM': (rim, 'snare', -0.08), 'CLAP': (clap, 'snare', 0.0),
    'HAT': (hat, 'hats', 0.22), 'OHAT': (lambda v, var=0: hat(v, var, True), 'hats', 0.22), 'RIDE': (ride, 'hats', 0.30),
    'SHAKER': (shaker, 'perc', -0.30), 'WOOD': (wood, 'perc', 0.38), 'TOM': (tom, 'perc', -0.2),
}
VOICES = {'KEYS': 'rhodes', 'BASS': 'bass', 'LEAD': 'lead', 'PAD': 'pad', 'ARP': 'pluck', 'PLUCK': 'pluck'}


def render_tracks(perf: Performance, passes: int = 2) -> dict:
    """Toca la interpretación `passes` veces seguidas y devuelve un búfer estéreo en seco por pista. La batería sale
    repartida en grupos («DRUMS:kick», «DRUMS:snare»…) para tratarlos por separado en la mezcla."""
    loop = perf.duration
    n = int(round(loop * SR)) * passes
    out: dict = {}
    for name, events in perf.tracks.items():
        if perf.kinds[name] == 'perc':
            groups = {g: np.zeros((n, 2)) for g in ('kick', 'snare', 'hats', 'perc')}
            cache: dict = {}
            for i, h in enumerate(events):
                h: PHit
                fn, group, pan = KIT[h.name]
                key = (h.name, h.vel // 4, i % 3)                 # tres variantes por sonido: ningún golpe es calcado al anterior
                if key not in cache:
                    cache[key] = fn(h.vel, i % 3)
                for p in range(passes):
                    _add(groups[group], cache[key], h.t + p * loop, pan)
            for g, b in groups.items():
                out[f'{name}:{g}'] = b
            continue
        voice = perf.attrs.get(name, {}).get('inst', VOICES.get(name, 'pluck'))
        buf = np.zeros((n, 2))
        cache = {}
        for e in events:
            e: PNote
            f = midi_to_hz(e.pitch)
            pad_sig = pad(f, e.dur, e.vel, e.t, loop) if voice == 'pad' else None
            for p in range(passes):
                t = e.t + p * loop
                if voice == 'pad':
                    _add(buf, pad_sig, t)
                elif voice == 'lead':
                    key = (e.pitch, round(e.dur, 3), e.vel, e.slide_from)
                    if key not in cache:
                        cache[key] = lead(f, e.dur, e.vel, midi_to_hz(e.slide_from) if e.slide_from is not None else None)
                    _add(buf, cache[key], t)
                else:
                    key = (e.pitch, round(e.dur, 3), e.vel)
                    if key not in cache:
                        cache[key] = {'rhodes': rhodes, 'bass': bass, 'pluck': pluck}[voice](f, e.dur, e.vel)
                    # el teclado abre un poco el acorde en el estéreo: graves a un lado, agudos al otro
                    pan = float(np.clip((e.pitch - 58) / 40, -0.35, 0.35)) if voice == 'rhodes' else 0.0
                    _add(buf, cache[key], t, pan)
        out[name] = buf
    return out
