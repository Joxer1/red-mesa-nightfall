#!/usr/bin/env python3
"""Bake the three original Red Mesa oscillator motifs into one mobile MP3 bank."""
import array
import json
import math
import re
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
RATE = 24000

def constants():
    js = (REPO / "son-cikis/forecourt.js").read_text()
    notes = json.loads(re.search(r"const RADIO_NOTES = (\[.*?\]);", js).group(1))
    beat = float(re.search(r"RADIO_BEAT_SECONDS = ([.\d]+);", js)[1])
    segment = float(re.search(r"MOBILE_RADIO_SEGMENT_SECONDS = ([.\d]+);", js)[1])
    return notes, beat, segment

def build(output):
    notes, beat, segment = constants()
    beat_samples = round(beat * RATE)
    beats = round(segment / beat)
    assert beats * beat_samples == round(segment * RATE)
    seconds = 0.25
    with tempfile.TemporaryDirectory() as temp:
        wav = Path(temp) / "radio.wav"
        with wave.open(str(wav), "wb") as stream:
            stream.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            cached = {}
            for channel, motif in enumerate(notes):
                for i in range(beats):
                    hz = motif[i % len(motif)]
                    key = (channel == 0, hz)
                    if key not in cached:
                        samples = array.array("h", [0]) * beat_samples
                        if hz:
                            for frame in range(round(seconds * RATE)):
                                t = frame / RATE
                                # Match the original attack and decay. Bake a
                                # stronger mobile mix since iOS controls volume.
                                envelope = 0.001 * 650 ** (t / 0.015) if t < 0.015 else 0.65 * (1 / 650) ** ((t - 0.015) / 0.235)
                                tone = math.sin(2 * math.pi * hz * t)
                                if channel == 0:
                                    tone = 2 * math.asin(tone) / math.pi
                                samples[frame] = round(tone * envelope * 0.32 * 32767)
                        if sys.byteorder != "little":
                            samples.byteswap()
                        cached[key] = samples.tobytes()
                    stream.writeframesraw(cached[key])
        output.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            ["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(wav),
             "-codec:a", "libmp3lame", "-b:a", "24k", "-ar", str(RATE), str(output)],
            check=True,
        )

if __name__ == "__main__":
    build(Path(sys.argv[1]))
