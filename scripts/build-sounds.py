"""Gera os sons de toque do app (graves, curtos e baixos). Uso: python3 scripts/build-sounds.py
O som de conclusão (task_complete) e o de fim do timer não são gerados aqui: ficam como estão."""
import pathlib
import subprocess
import tempfile

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 44100
OUT = pathlib.Path(__file__).resolve().parent.parent / 'www/assets/audio/sfx'
rng = np.random.default_rng(7)


def t(ms):
    return np.arange(int(SR * ms / 1000)) / SR


def lowpass(x, hz):
    return sosfilt(butter(4, hz, 'low', fs=SR, output='sos'), x)


def wood(freq, ms, decay=45, tick=0.10):
    """Batida macia de madeira: fundamental + um parcial curto e um toque abafado."""
    x = t(ms)
    body = np.sin(2 * np.pi * freq * x) * np.exp(-x * decay)
    body += 0.18 * np.sin(2 * np.pi * freq * 2.76 * x) * np.exp(-x * decay * 3)
    body += tick * lowpass(rng.standard_normal(len(x)), 1400) * np.exp(-x * 260)
    return body * np.minimum(1, x / 0.003)


def seq(parts, total):
    out = np.zeros(int(SR * total / 1000))
    for at, sig, vol in parts:
        i = int(SR * at / 1000)
        n = min(len(sig), len(out) - i)
        out[i:i + n] += sig[:n] * vol
    return out


def glide(f0, f1, ms, decay):
    x = t(ms)
    f = f0 + (f1 - f0) * (1 - np.exp(-x * 28))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * decay) * np.minimum(1, x / 0.006)


def air(ms, hz):
    x = t(ms)
    return lowpass(rng.standard_normal(len(x)), hz) * np.sin(np.pi * x / x[-1]) ** 2


SOUNDS = {
    'tap_soft': (wood(294, 90, 70), 0.24),
    'tap_primary': (seq([(0, wood(330, 130, 42), 1), (0, wood(495, 130, 55, 0), 0.35)], 150), 0.34),
    'toggle_on': (seq([(0, wood(330, 90, 60), 0.8), (55, wood(440, 120, 45, 0.04), 1)], 190), 0.30),
    'toggle_off': (seq([(0, wood(440, 90, 60), 0.8), (55, wood(330, 120, 45, 0.04), 1)], 190), 0.28),
    'swipe': (air(150, 900), 0.20),
    'panel_open': (seq([(0, glide(196, 294, 190, 18), 1), (0, air(170, 700), 0.8)], 210), 0.24),
    'panel_close': (seq([(0, glide(294, 196, 170, 22), 1), (0, air(150, 600), 0.7)], 190), 0.22),
    'timer_start': (seq([(0, wood(330, 220, 20), 0.8), (110, wood(494, 300, 14, 0.03), 1)], 430), 0.38),
    'error': (seq([(0, wood(233, 140, 30), 1), (95, wood(196, 190, 24), 1)], 300), 0.36),
    'water_drop': (seq([(0, glide(420, 860, 120, 34), 1), (70, glide(560, 1040, 110, 40), 0.45)], 200), 0.34),
}

for name, (sig, peak) in SOUNDS.items():
    fade = np.minimum(1, np.arange(len(sig))[::-1] / (SR * 0.012))
    sig = sig * fade / np.abs(sig).max() * peak
    with tempfile.NamedTemporaryFile(suffix='.wav') as tmp:
        wavfile.write(tmp.name, SR, (sig * 32767).astype(np.int16))
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', tmp.name, '-ac', '1', '-b:a', '96k', str(OUT / f'{name}.mp3')], check=True)
    spec, fr = np.abs(np.fft.rfft(sig)), np.fft.rfftfreq(len(sig), 1 / SR)
    print(f'{name:12s} pico {peak:.2f}  brilho {int((spec * fr).sum() / spec.sum())} Hz')
