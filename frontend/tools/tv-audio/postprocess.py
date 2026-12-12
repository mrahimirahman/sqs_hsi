"""Trim, normalise and fade SAPI placeholder clips; synthesise the chime. Stdlib only.

usage: python postprocess.py <raw_dir> <out_dir>
"""
import array
import math
import os
import sys
import wave

RATE = 16000
THRESHOLD = 500        # amplitude under which a sample counts as silence
PAD = int(0.02 * RATE)  # keep 20 ms around the speech
FADE = int(0.01 * RATE)
PEAK = 0.85 * 32767


def read(path):
    with wave.open(path, 'rb') as w:
        assert w.getnchannels() == 1 and w.getsampwidth() == 2, path
        data = array.array('h', w.readframes(w.getnframes()))
    return data


def write(path, samples):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(array.array('h', samples).tobytes())


def tidy(samples):
    loud = [i for i, s in enumerate(samples) if abs(s) > THRESHOLD]
    if not loud:
        return samples
    start = max(0, loud[0] - PAD)
    end = min(len(samples), loud[-1] + PAD)
    clip = list(samples[start:end])
    peak = max(abs(s) for s in clip) or 1
    gain = PEAK / peak
    out = []
    n = len(clip)
    for i, s in enumerate(clip):
        f = min(1.0, i / FADE, (n - 1 - i) / FADE) if FADE else 1.0
        out.append(int(max(-32768, min(32767, s * gain * f))))
    return out


def chime():
    """Two-tone 'ding-dong' (E5 then C5) with exponential decay, about 1.1 s."""
    out = []
    for freq, length in ((659.25, 0.45), (523.25, 0.65)):
        n = int(length * RATE)
        for i in range(n):
            t = i / RATE
            env = math.exp(-4.0 * t) * min(1.0, i / (0.005 * RATE))
            v = math.sin(2 * math.pi * freq * t) + 0.3 * math.sin(4 * math.pi * freq * t)
            out.append(int(0.45 * 32767 * env * v / 1.3))
    return out


def main(raw, out):
    for lang in ('en', 'ms'):
        folder = os.path.join(raw, lang)
        for name in sorted(os.listdir(folder)):
            write(os.path.join(out, lang, name), tidy(read(os.path.join(folder, name))))
    write(os.path.join(out, 'chime.wav'), chime())


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
