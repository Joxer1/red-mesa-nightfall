"""Optional offline authoring. Use the Enpe voice cache from the camp voices."""
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import wave
from enpe_voice import EnpeVoice
import numpy as np

root=Path(__file__).resolve().parents[1]
work=root/'son-cikis/assets/station-scenery/voices'
engine=EnpeVoice(cache=os.environ.get('CAMP_VOICE_MODEL_CACHE'))
manifest={}
bank='courier-voice-v1'
with tempfile.TemporaryDirectory() as scratch:
    wav=Path(scratch)/'courier.wav'
    at=0
    with wave.open(str(wav),'wb') as dest:
        dest.setparams((1,2,24000,0,'NONE','not compressed'))
        for key,lines in json.loads((root/'tools/courier-voice-script.json').read_text()).items():
            for i,text in enumerate(lines):
                voice='f' if len(lines)>1 and i==0 else 'm'
                persona='Müşteri' if key=='courier_request' else 'Sürücü'
                data=engine.wave(text,persona,voice)
                with wave.open(io.BytesIO(data)) as src:
                    sig=np.frombuffer(src.readframes(src.getnframes()),dtype='<i2').astype(float)/32768
                if key.startswith('courier_worn_'):
                    # A brief soft nonverbal exhalation precedes the spoken line.
                    n=11520; t=np.arange(n)/24000; rng=np.random.default_rng(100+i+int(key[-1]))
                    white=rng.normal(size=n)
                    air=np.convolve(white,np.hanning(17)/8,mode='same')
                    envelope=np.sin(np.pi*np.minimum(1,t/.48))**1.3
                    sig=np.concatenate(((air*.21+.064*np.sin(t*2*np.pi*(91-13*t)))*envelope,np.zeros(1000),sig))
                rms=np.sqrt(np.mean(sig*sig));peak=np.max(np.abs(sig))
                sig*=min(2.8,.108/rms,.90/peak)
                sig[:144]*=np.linspace(0,1,144);sig[-144:]*=np.linspace(1,0,144)
                frames=(sig*32767).astype('<i2')
                dest.writeframes(frames.tobytes()+b'\0'*4800)
                manifest.setdefault(key,{})[voice]=[dict(bank=bank,text=text,at=round(at/24000,6),duration=round(len(frames)/24000,6))]
                at+=len(frames)+2400
                print(key,voice,f'{len(frames)/24000:.2f}s',flush=True)
    subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-ac','1','-b:a','36k',str(work/(bank+'.mp3'))],check=True)
(root/'son-cikis/courier-voice-clips.mjs').write_text('// Offline Turkish courier voice sprite.\nexport const COURIER_VOICE_CLIPS=Object.freeze('+json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+');\n')
