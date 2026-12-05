"""Offline authoring only. No code or model runs in the web game.

Recover the pinned synthesizer if needed:
git show 7978f3bf82384e824ae92de61f4abb9346bea3d2:tools/son_cikis_npc_voice.py > /tmp/checkout_enpe.py
pip install numpy onnxruntime==1.23.2
PYTHONPATH=/tmp python tools/generate-checkout-scripted-audio.py
"""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import wave

from checkout_enpe import EnpeVoice
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
VOICES = ROOT / 'son-cikis/assets/station-scenery/voices'
SCRIPT = json.loads((ROOT / 'tools/checkout-scripted-turkish.json').read_text())
TURNS = {
    'Müşteri': [(topic + suffix, pair[i]) for topic, pair in SCRIPT.items()
               for i, suffix in enumerate(('_open','_follow'))]
               + [(topic + '_bye', bye) for topic, bye in {
                   'water':'Suyu yanıma alayım, diğerlerini poşetleyebilirsiniz. Teşekkür ederim, kolay gelsin.',
                   'sandwich':'Sandviçi birazdan açarım. Teşekkürler, iyi çalışmalar.',
                   'coffee':'Kahve elimde dursun, teşekkür ederim. Kolay gelsin.',
                   'chocolate':'Çikolatayı diğerlerinin üstüne bırakabilir misiniz? Sağ olun, iyi günler.',
                   'energy':'İçeceği ayrı alabilirim. Teşekkürler, kolay gelsin.',
                   'chips':'Cipsi sıkıştırmadan koyabilirsek sevinirim. Teşekkür ederim.',
                   'biscuit':'Bisküvi kırılmasın yeter, gerisi tamam. Kolay gelsin.',
                   'soda':'Sodayı şimdi yanıma alayım. Teşekkür ederim, iyi günler.',
                   'milk':'Sütü poşetin dibine koyabiliriz. Teşekkür ederim, kolay gelsin.',
                   'bread':'Ekmeği elimde götüreyim. Teşekkürler, iyi çalışmalar.',
                   'gum':'Sakızı cebime koyayım, poşete gerek yok. Sağ olun.',
                   'special-coffee':'Özel soğuk kahveyi elden alayım, teşekkür ederim.',
                   'special-chocolate':'Kutuyu ezmeden koyabilirsek iyi olur. Teşekkür ederim.',
                   'gourmet-biscuit':'Gurme bisküviyi üste bırakabilir misiniz? Sağ olun.',
                   'basket':'Bunları tek poşette taşıyabilirim. Teşekkür ederim, iyi günler.'
               }.items()],
    'Kasiyer': [(topic+'_cashier',pair[2]) for topic,pair in SCRIPT.items()] +
               [('closing','Haklısınız. Ben kalan ürünlere de bakayım, sonra alışverişinizi toparlayalım.')]
}
engine=EnpeVoice(cache=os.environ.get('ENPE_CACHE') or '/tmp/checkout-models')
jobs=[(role,sex,bank) for role,kind in [('Müşteri','shopper'),('Kasiyer','cashier')]
      for sex in ('f','m') for bank in ['checkout-scripted-'+kind+'-'+sex]]

def make_bank(job):
    role,sex,bank=job
    metadata={}
    with TemporaryDirectory() as temp:
        dst=Path(temp)/'bank.wav'
        with wave.open(str(dst),'wb') as output:
            rate=None
            for key,line in TURNS[role]:
                with wave.open(BytesIO(engine.wave(line,role,sex))) as raw:
                    sampled=raw.getframerate()
                    pcm=np.frombuffer(raw.readframes(raw.getnframes()),dtype='<i2')
                if rate is None:
                    rate=sampled
                    output.setparams((1,2,rate,0,'NONE','not compressed'))
                    output.writeframes(np.zeros(int(rate*.10),dtype='<i2').tobytes())
                assert sampled==rate and len(pcm)>rate
                at=output.getnframes()/rate
                output.writeframes(pcm.tobytes())
                output.writeframes(np.zeros(int(rate*.11),dtype='<i2').tobytes())
                metadata['checkout_scene_'+key]={'bank':bank,'text':line,'at':round(at,5),'duration':round(len(pcm)/rate,5)}
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(dst),
                        '-c:a','libmp3lame','-b:a','40k','-ac','1',str(VOICES/(bank+'.mp3'))],check=True)
    return sex,metadata

out=defaultdict(dict)
# Enpe serializes inference itself. Up to four banks can encode in parallel.
with ThreadPoolExecutor(max_workers=4) as pool:
    for sex,clips in pool.map(make_bank,jobs):
        for key,entry in clips.items():out[key][sex]=[entry]
assert all(set(v)=={'f','m'} for v in out.values())
(VOICES/'checkout-scripted-clips.mjs').write_text(
    '// Offline authored fictional clips. See tools/generate-checkout-scripted-audio.py.\n'
    'export const CHECKOUT_SCRIPTED_CLIPS=Object.freeze('+json.dumps(out,ensure_ascii=False,separators=(',',':'))+');\n'
)
print(sum(len(v) for v in out.values()),'clips')
