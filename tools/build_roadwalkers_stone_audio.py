"""Offline-only Turkish roadwalker authoring. Recover the pinned Enpe helper with:
git show 7978f3b:tools/son_cikis_npc_voice.py > /tmp/enpe_voice.py
Install onnxruntime==1.23.2, numpy<3 and ffmpeg, then set PYTHONPATH=/tmp.
Existing audio bank and clip entries are not regenerated.
"""
from io import BytesIO
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
import wave
from enpe_voice import EnpeVoice

LINES = [
    "Dur, şu yerdeki çizgili taşa bak. Uzaktan birinin tebeşirle çizdiği çizgi sandım. Desen taşın içine kadar gidiyor.",
    "Babam böyle taşları pencere önüne dizerdi. Küçükken bunlarla yolumu bulabileceğimi düşünürdüm, pervaza harita bile çizmiştim.",
    "Bir tarafı güneşte bembeyaz görünüyor, öteki tarafı neredeyse mor. Bırakalım dursun. Dönüşte burada mı diye bakarız.",
    "Olur. Biri alıp götürürse de onun hikâyesine karışmıştır artık. Gel, viraja kadar yürüyelim, gölge oradan başlıyor.",
]

root = Path(__file__).resolve().parents[1]
out = root / "son-cikis/assets/station-scenery/voices/roadwalkers-stone.mp3"
manifest = root / "son-cikis/roadwalkers-clips.mjs"
engine = EnpeVoice(cache=os.environ.get("ROADWALKERS_ENPE_CACHE", "/tmp/stone-author/models"))
source = manifest.read_text(encoding="utf-8")
clips = json.loads(re.search(r"Object.freeze\((\{[\s\S]*\})\);", source).group(1))
at = 0
with TemporaryDirectory() as td:
    wav = Path(td) / "stone.wav"
    with wave.open(str(wav), "wb") as target:
        target.setnchannels(1)
        target.setsampwidth(2)
        target.setframerate(24000)
        for i, line in enumerate(LINES):
            sex = "f" if i % 2 == 0 else "m"
            key = f"roadwalkers_4_{i+1}"
            with wave.open(BytesIO(engine.wave(line, "Müşteri", sex))) as voice:
                assert (voice.getnchannels(), voice.getsampwidth(), voice.getframerate()) == (1, 2, 24000)
                samples = voice.readframes(voice.getnframes())
            duration = len(samples) / 48000
            assert 2 < duration < 13, duration
            clips[key] = {sex: [{"bank": "roadwalkers-stone", "at": round(at, 6), "duration": round(duration, 6), "text": line}]}
            target.writeframes(samples + bytes(48000 // 4))
            at += duration + .25
            print(key, round(duration, 2), flush=True)
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav), "-codec:a", "libmp3lame", "-b:a", "40k", str(out)], check=True)
manifest.write_text("// Turkish voices generated offline by tools/build_roadwalkers_audio.py and tools/build_roadwalkers_stone_audio.py.\n"
                    "export const ROADWALKER_CLIP_BANK=Object.freeze(" + json.dumps(clips, ensure_ascii=False, indent=2) + ");\n", encoding="utf-8")
