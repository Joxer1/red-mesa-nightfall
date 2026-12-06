"""Produce the original offline Turkish camp routine dialogue with Enpe AI."""
import io,json,pathlib,subprocess,tempfile,wave
from enpe_voice import EnpeVoice

root=pathlib.Path(__file__).resolve().parents[1]
work=root/'son-cikis/assets/station-scenery/voices'
engine=EnpeVoice(cache='/tmp/dune-input/models')
groups=json.loads((root/'tools/desert-routines-script.json').read_text())
manifest={}
for part,lines in groups.items():
    bank='camp-routine-'+part
    with tempfile.TemporaryDirectory() as scratch:
        path=pathlib.Path(scratch)/'bank.wav'
        at=0
        with wave.open(str(path),'wb') as dest:
            dest.setparams((1,2,24000,0,'NONE','not compressed'))
            for i,text in enumerate(lines):
                voice=('f','m')[i%2]
                data=engine.wave(text, 'Müşteri' if i%2==0 else 'Pompacı',voice)
                with wave.open(io.BytesIO(data)) as src:
                    n=src.getnframes()
                    dest.writeframes(src.readframes(n)+b'\0'*4800)
                manifest[f'routine_{part}_{i}']={voice:[dict(bank=bank,text=text,at=round(at/24000,6),duration=round(n/24000,6))]}
                at+=n+2400
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(path),'-ac','1','-b:a','40k',str(work/(bank+'.mp3'))],check=True)
        print(part,round(at/24000,2),flush=True)
(root/'son-cikis/desert-routines-clips.mjs').write_text('// Authored offline Turkish voice recordings.\nexport const ROUTINE_CLIPS=Object.freeze('+json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+');\n')
