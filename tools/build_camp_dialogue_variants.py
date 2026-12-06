"""Authoring only: produce Turkish MP3 sprite banks; never imported by the game.

Use the same licensed Enpe offline voice synthesis described in the released
desert story authoring tool. Run with the enpe_voice module on PYTHONPATH.
CAMP_VOICE_MODEL_CACHE optionally points to a warmed Enpe model directory.
"""
import io
import argparse
import re
import json
import os
from pathlib import Path
import subprocess
import tempfile
import wave
import numpy as np
from enpe_voice import EnpeVoice

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "son-cikis/assets/station-scenery/voices"
SCRIPT = ROOT / "tools/camp-dialogue-variants.json"
SAMPLE_RATE = 24000
PADDING = 2400
engine = EnpeVoice(cache=os.environ.get("CAMP_VOICE_MODEL_CACHE"))
parser = argparse.ArgumentParser()
parser.add_argument("--context", action="append", help="Render these contexts and retain existing others")
args = parser.parse_args()
existing = ROOT / "son-cikis/camp-dialogue-data.mjs"
if args.context and existing.is_file():
    raw = existing.read_text()
    read_const = lambda name: json.loads(re.search(r"export const " + name + r"=Object.freeze\(([^\n]+)\);", raw)[1])
    manifest = read_const("CAMP_DIALOGUE_CLIPS")
    variants = read_const("CAMP_DIALOGUE_VARIANTS")
else:
    manifest = {}
    variants = {}


def prepare_voice(voiced_wav):
    with wave.open(io.BytesIO(voiced_wav)) as source:
        assert source.getparams()[:3] == (1, 2, SAMPLE_RATE)
        clip = np.frombuffer(source.readframes(source.getnframes()), dtype="<i2").astype(np.float64) / 32768.0
    # Trim substantial lead/trailing silence while protecting quiet consonants
    # and keeping at least 50 ms of room before/after detected speech.
    windows = np.array_split(clip, max(1, len(clip) // 240))
    active = [i for i, w in enumerate(windows) if np.sqrt(np.mean(w * w)) > .012]
    if active:
        hop = len(clip) / len(windows)
        clip = clip[max(0, int((active[0] - 5) * hop)):min(len(clip), int((active[-1] + 6) * hop))]
    peak = np.max(np.abs(clip))
    rms = np.sqrt(np.mean(clip * clip))
    assert len(clip) > SAMPLE_RATE * .32 and rms > .009, (len(clip), rms)
    # Audible in the level mix without surprise spikes.
    clip *= min(3.3, .112 / rms, .86 / peak)
    fade = 192
    clip[:fade] *= np.linspace(0, 1, fade)
    clip[-fade:] *= np.linspace(1, 0, fade)
    return (clip * 32767).astype("<i2")


authored = json.loads(SCRIPT.read_text())
for label in (args.context or []):
    if label not in authored:
        parser.error("unknown context: "+label)
for context, branch_set in authored.items():
    if args.context and context not in args.context:
        continue
    if context in variants:
        for lines in variants[context]:
            for _, key in lines:
                manifest.pop(key, None)
    bank = "camp-voices2-" + context
    variants[context] = []
    at = 0
    with tempfile.TemporaryDirectory() as scratch:
        raw = Path(scratch) / "speech.wav"
        with wave.open(str(raw), "wb") as output:
            output.setparams((1, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
            for branch, lines in enumerate(branch_set):
                options = []
                for index, (speaker, text) in enumerate(lines):
                    voice = ("f", "m")[speaker]
                    data = engine.wave(text, ("Müşteri", "Pompacı")[speaker], voice)
                    pcm = prepare_voice(data)
                    key = f"campv2_{context}_{branch}_{index}"
                    manifest[key] = {voice: [{
                        "bank": bank, "at": round(at / SAMPLE_RATE, 6),
                        "duration": round(len(pcm) / SAMPLE_RATE, 6), "text": text
                    }]}
                    options.append([speaker, key])
                    output.writeframes(pcm.tobytes() + b"\0" * (PADDING * 2))
                    at += len(pcm) + PADDING
                variants[context].append(options)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(raw),
                        "-ac", "1", "-b:a", "32k", str(ASSETS / (bank + ".mp3"))], check=True)
    print(f"{context}: {at / SAMPLE_RATE:.2f}s", flush=True)

payload = json.dumps(manifest, ensure_ascii=False, separators=(",", ":"))
index_payload = json.dumps(variants, ensure_ascii=False, separators=(",", ":"))
(ROOT / "son-cikis/camp-dialogue-data.mjs").write_text(
    f"// Generated offline by tools/build_camp_dialogue_variants.py.\n"
    f"export const CAMP_DIALOGUE_CLIPS=Object.freeze({payload});\n"
    f"export const CAMP_DIALOGUE_VARIANTS=Object.freeze({index_payload});\n"
)
