#!/usr/bin/env python3
"""Render the original Son Çıkış cue 'Akşamüstü Molası' (numpy + ffmpeg)."""
import pathlib
import subprocess
import tempfile
import wave

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[1]
RATE = 32000
BEAT = 60 / 76
BARS = [
    (50, (54, 57, 61, 64)), (45, (57, 59, 61, 64)),
    (47, (54, 57, 62, 66)), (43, (55, 57, 59, 62)),
    (50, (54, 57, 61, 64)), (42, (54, 57, 61, 64)),
    (43, (55, 59, 62, 66)), (45, (57, 59, 62, 64)),
    (47, (54, 57, 62, 66)), (45, (57, 59, 61, 64)),
    (43, (55, 59, 62, 66)), (42, (54, 57, 61, 64)),
    (40, (52, 55, 59, 62)), (43, (55, 57, 59, 62)),
    (50, (54, 57, 61, 64)), (45, (57, 59, 62, 64)),
    (50, (54, 57, 61, 64)), (42, (54, 57, 61, 64)),
    (47, (54, 57, 62, 66)), (43, (55, 57, 59, 62)),
    (40, (52, 55, 59, 62)), (43, (55, 59, 62, 66)),
    (45, (57, 59, 62, 64)), (45, (54, 57, 61, 64)),
]
MELODY = {
    0: [(1.25, 69), (2.75, 66)], 1: [(.5, 64), (2.5, 66)],
    2: [(.5, 69), (1.75, 71), (3.25, 69)], 3: [(1.25, 66), (2.75, 64)],
    4: [(1.5, 62)], 6: [(1, 66), (2.5, 67)], 7: [(1, 64), (3.25, 61)],
    8: [(.75, 62), (2.25, 66), (3.5, 69)], 9: [(1.75, 71), (3.0, 73)],
    10: [(.5, 74), (2.25, 71)], 11: [(1.75, 69)],
    12: [(1, 67), (2.75, 66)], 13: [(.75, 62), (2.25, 64)],
    14: [(1.25, 66), (3, 69)], 15: [(1.5, 64)],
    16: [(1.25, 69), (2.75, 66)], 17: [(.5, 64), (2.5, 66)],
    18: [(.5, 69), (1.75, 71), (3.25, 69)], 19: [(1.25, 66), (2.75, 64)],
    20: [(1.75, 62)], 21: [(.75, 66), (3.0, 67)],
    22: [(1.25, 64), (2.75, 66)], 23: [(1.0, 61)],
}


def main():
    n = round(len(BARS) * 4 * BEAT * RATE)
    mix = np.zeros((n, 2))
    rng = np.random.default_rng(52361)
    modes = {
        # Each tuple gives the partial, gain and lifetime in seconds.
        'felt': ((1, 1, .90), (2.0005, .17, .40), (3.002, .086, .23), (4.008, .039, .13)),
        'nylon': ((1, 1, 1.16), (2, .38, .55), (3.001, .12, .26), (4.002, .125, .20), (5.01, .027, .11)),
        'bass': ((1, 1, .78), (2, .12, .25), (3, .04, .16)),
    }

    def note(beat, pitch, level, color, pan):
        duration = {'felt': 3.5, 'nylon': 3.6, 'bass': 2.1}[color]
        onset = {'felt': .012, 'nylon': .019, 'bass': .030}[color]
        t = np.arange(round(duration * RATE)) / RATE
        freq = 440 * 2**((pitch - 69) / 12)
        y = np.zeros(t.size)
        for h, amplitude, decay in modes[color]:
            y += amplitude * np.sin(2*np.pi * freq * h * t + rng.uniform(-.38, .38)) * np.exp(-t/decay)
        y *= (1 - np.exp(-t/onset)) * np.minimum(1, (duration-t) / .32)**2 * level
        start = round((beat * BEAT + rng.uniform(-.020, .020)) * RATE) % n
        stereo = y[:, None] * np.sqrt([.5*(1-pan), .5*(1+pan)])
        # Lay over the loop boundary, keeping room decay continuous.
        i = min(n-start, t.size)
        mix[start:start+i] += stereo[:i]
        mix[:t.size-i] += stereo[i:]

    for i, (root, chord) in enumerate(BARS):
        b = 4*i
        note(b+.03, root-12, .155, 'bass', -.04)
        note(b+2.5, root-5 if i % 4 != 3 else root-12, .08, 'bass', .04)
        for j, (at, p) in enumerate(zip((.18,.47,.80,1.13),chord)):
            note(b+at, p, (.071 if j <= 1 else .063), 'felt', -.25 + j*.14)
        for j, (at, p) in enumerate(zip((2,2.34,2.67),chord[::-1])):
            if not (i % 8 == 7 and j == 2):
                note(b+at, p, .044, 'felt', .15-j*.12)
        for k, (at, p) in enumerate(MELODY.get(i, ())):
            note(b+at, p, .109 if k < 1 else .096, 'nylon', .22)

    dry = mix.copy()
    for side in range(2):
        for delay,gain in ((.047, .12), (.101, .086), (.181, .071), (.271, .040)):
            delay += side * .012
            mix[:,side] += gain * np.roll(dry[:,1-side], round(delay*RATE))
    mix *= .71 / np.abs(mix).max()
    output = ROOT / 'son-cikis/assets/station-scenery/cozy-score.mp3'
    with tempfile.TemporaryDirectory() as directory:
        wav_path = pathlib.Path(directory) / 'cozy.wav'
        with wave.open(str(wav_path), 'wb') as wav:
            wav.setparams((2, 2, RATE, 0, 'NONE', 'not compressed'))
            wav.writeframes((mix*32767).astype('<i2').tobytes())
        subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-y','-i',str(wav_path),
                        '-c:a','libmp3lame','-b:a','48k',
                        '-metadata','title=Akşamüstü Molası','-metadata','artist=Son Çıkış',
                        str(output)],check=True)


if __name__ == '__main__':
    main()
