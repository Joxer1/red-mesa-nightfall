"""Generate real clip-level lip opening curves from the shipped, decoded MP3."""
import json
from pathlib import Path
import re
import subprocess
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
BANKS = ROOT / "son-cikis/assets/station-scenery/voices"
DATA = ROOT / "son-cikis/camp-dialogue-data.mjs"
VOICE_RATE = 24000
RATE = 40
STEP = VOICE_RATE // RATE
manifest = json.loads(re.search(r"export const CAMP_DIALOGUE_CLIPS=Object.freeze\(([^\n]+)\);", DATA.read_text())[1])
decoded = {}
curves = {}

for key, voices in manifest.items():
    clip = next(iter(voices.values()))[0]
    name = clip["bank"]
    if name not in decoded:
        pcm = subprocess.check_output(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i",
            str(BANKS / (name + ".mp3")), "-f", "f32le", "-ac", "1", "-ar", str(VOICE_RATE), "-"])
        decoded[name] = np.frombuffer(pcm, dtype="<f4")
    start, length = [round(clip[k] * VOICE_RATE) for k in ("at", "duration")]
    speech = decoded[name][start:start+length]
    assert len(speech) == length, (name, key, len(speech), length)
    curve = []
    for i in range(0, length, STEP):
        # 30 ms RMS and 25 ms sampling preserve voiced pulses without fast flicker.
        sample = speech[max(0,i - 60):i + STEP + 60]
        level = np.sqrt(np.mean(sample * sample))
        gain = np.clip((level - .009) / .25, 0, 1) ** .72
        curve.append(chr(48 + int(round(gain * 63))))
    curves[key] = "".join(curve)

output = json.dumps(curves, ensure_ascii=False, separators=(",", ":"))
(ROOT / "son-cikis/camp-dialogue-mouth.mjs").write_text(
   f"// Offline envelope from the actual Turkish MP3 clip at 40 Hz.\n"
   f"export const CAMP_MOUTH_RATE={RATE};\n"
   f"export const CAMP_MOUTH_CURVES=Object.freeze({output});\n"
)
