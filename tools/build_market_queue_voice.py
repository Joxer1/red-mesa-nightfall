"""Author both synthetic shopper voices using the existing Enpe offline helper."""
import io, json, os, subprocess, wave
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from enpe_voice import EnpeVoice

LINES = (
    "Ya siktir, daha ne kadar bekleyeceğim? Ben çıkıyorum.",
    "Bu ne lan, sıra bir adım ilerlemedi. Ben yokum.",
    "Yeter be, kasada kök saldık! Bırak, başka yerden alırım.",
    "Hay aksi ya. Daha fazla bekleyemem, kusura bakma.",
    "Bu ne biçim sıra be? Boş ver, ben gidiyorum.",
    "Of, yine geç kaldım. Sonra uğrarım, hadi kolay gelsin.",
)
root = Path(__file__).resolve().parents[1] / "son-cikis"
engine = EnpeVoice(os.environ.get("ENPE_CACHE"))
with TemporaryDirectory() as tmp:
    for voice in ("f", "m"):
        wav = Path(tmp) / f"{voice}.wav"
        output = {}
        with wave.open(str(wav), "wb") as bank:
            bank.setparams((1,2,24000,0,"NONE","not compressed"))
            samples = 0
            for i, text in enumerate(LINES):
                with wave.open(io.BytesIO(engine.wave(text,"Müşteri",voice)), "rb") as entry:
                    count = entry.getnframes()
                    bank.writeframes(entry.readframes(count))
                key = f"market_queue_depart_{i}"
                output[key] = {voice:[{"bank":f"market-queue-{voice}","text":text,"at":samples/24000,"duration":count/24000}]}
                bank.writeframes(b"\0" * 9600)
                samples += count + 4800
        if voice == "f": total = output
        else:
            for key,value in output.items(): total[key].update(value)
        dst=root / "assets" / "station-scenery" / "voices" / f"market-queue-{voice}.mp3"
        subprocess.run(["ffmpeg","-loglevel","error","-y","-i",str(wav),"-codec:a","libmp3lame","-b:a","48k",str(dst)],check=True)
    source="export const MARKET_QUEUE_CLIPS=Object.freeze("+json.dumps(total,ensure_ascii=False,separators=(",",":"))+");\n"
    (root/"market-queue-clips.mjs").write_text(source,encoding="utf-8")
