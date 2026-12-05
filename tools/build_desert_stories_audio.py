"""Offline authored audio sprites. Never invoked by the game.
Use pinned Enpe fallback: fetch historical tools/son_cikis_npc_voice.py as
/tmp/desert-tts/enpe_voice.py; see the sibling license/credits file.
"""
import json, pathlib, wave, io, subprocess, tempfile
from enpe_voice import EnpeVoice

ROOT = pathlib.Path(__file__).resolve().parents[1]
DIR = ROOT / "son-cikis/assets/station-scenery/voices"
SCRIPTS = json.loads((ROOT/"tools/desert-stories-script.json").read_text())
output={}
engine=EnpeVoice(cache="/tmp/desert-tts/models")
for scene in SCRIPTS:
    name="desert-stories-"+scene["id"]
    with tempfile.TemporaryDirectory() as temp:
        raw=pathlib.Path(temp)/"bank.wav"
        cursor=0
        with wave.open(str(raw),"wb") as out:
            out.setnchannels(1); out.setsampwidth(2); out.setframerate(24000)
            for i,(role,line) in enumerate(scene["lines"]):
                voice=scene["voices"][role]
                clip=engine.wave(line,"Müşteri" if role==0 else "Pompacı",voice)
                with wave.open(io.BytesIO(clip)) as clipw:
                    assert clipw.getparams()[:3]==(1,2,24000)
                    frames=clipw.getnframes()
                    output["desert_"+scene["id"]+"_"+str(i)]={voice:[{"bank":name,"text":line,"at":round(cursor/24000,6),"duration":round(frames/24000,6)}]}
                    out.writeframes(clipw.readframes(frames))
                out.writeframes(b"\0"*4800)
                cursor+=frames+2400
                print(name,i,round(frames/24000,2),flush=True)
        subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-i",str(raw),"-ac","1","-b:a","40k",str(DIR/(name+".mp3"))],check=True)
(ROOT/"son-cikis/desert-stories-clips.mjs").write_text("// Authored offline recordings; no live synthesis.\nexport const DESERT_STORIES_CLIPS=Object.freeze("+json.dumps(output,ensure_ascii=False,separators=(",",":"))+");\n")
