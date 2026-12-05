"""Local Turkish audio from Enpe AI TTS v1 Turbo6, Apache-2.0.
Model: https://huggingface.co/Enpeai/enpe-ai-tts
Attributions: Antalia Voice Corpus, Alania TR 250h CC BY 4.0 subset,
Charactr Vocos (MIT), and normalizer-tr (Apache-2.0).
"""
from io import BytesIO
import json
from pathlib import Path
import re
import threading
from urllib.request import urlopen
import wave

BASE = "https://huggingface.co/Enpeai/enpe-ai-tts/resolve/daee1703cd9c8b7bdb2307b75448073a8e35bc3d/onnx_turbo_6adim"
FILES = ("config.json", "encoder.onnx", "decoder_step.onnx", "vocos_spec.onnx")
MAX_ASSET = 100 * 1024 * 1024
SPEAKERS = {
    "Pompacı": {"f": "kadin_1", "m": "erkek_4"},
    "Kasiyer": {"f": "kadin_1", "m": "erkek_4"},
    "Müşteri": {"f": "kadin_4", "m": "erkek_2"},
    "Sürücü": {"f": "kadin_2", "m": "erkek_1"},
}
NUMBERS = ("sıfır","bir","iki","üç","dört","beş","altı","yedi","sekiz","dokuz")
TENS = ("","on","yirmi","otuz","kırk","elli","altmış","yetmiş","seksen","doksan")

def number_words(token):
    n = int(token.group())
    if n < 10:
        return NUMBERS[n]
    if n < 100:
        return " ".join(s for s in (TENS[n//10], NUMBERS[n%10] if n%10 else "") if s)
    return " ".join(NUMBERS[int(c)] for c in token.group())

class EnpeVoice:
    def __init__(self, cache=None):
        self.cache = Path(cache or Path.home()/".son-cikis"/"turbo6-v1")
        self.lock = threading.Lock()
        self.sessions = None

    def load(self):
        import onnxruntime as ort
        import numpy as np
        self.cache.mkdir(parents=True, exist_ok=True)
        for name in FILES:
            dest = self.cache/name
            if dest.is_file():
                continue
            print("Türkçe NPC ses dosyası indiriliyor: "+name, flush=True)
            tmp = dest.with_suffix(".part")
            with urlopen(f"{BASE}/{name}", timeout=35) as src, tmp.open("wb") as dst:
                size = 0
                while block := src.read(1 << 20):
                    size += len(block)
                    if size > MAX_ASSET:
                        raise ValueError("oversized voice asset")
                    dst.write(block)
            tmp.replace(dest)
        cfg = json.loads((self.cache/FILES[0]).read_text(encoding="utf-8"))
        self.cfg = cfg
        self.vocab = {c: i for i, c in enumerate(cfg["vocab"])}
        self.mean = np.asarray(cfg["mel_mean"], dtype=np.float32)[:,None]
        self.std = np.asarray(cfg["mel_std"], dtype=np.float32)[:,None]
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 3
        self.sessions = [ort.InferenceSession(str(self.cache/name), sess_options=opts, providers=["CPUExecutionProvider"]) for name in FILES[1:]]

    def wave(self, text, role, voice):
        import numpy as np
        if not isinstance(text,str) or not isinstance(voice,str) or voice not in ("f","m") or not isinstance(role,str) or role not in SPEAKERS or not text.strip() or len(text)>180:
            raise ValueError("invalid voice request")
        with self.lock:
            if self.sessions is None:
                self.load()
            enc, dec, voc = self.sessions
            norm = re.sub(r"\d{1,8}", number_words, text.translate(str.maketrans("Iİ","ıi")).lower())
            ids = [self.vocab[c] for c in norm if c in self.vocab]
            if len(ids)<2 or len(ids)>240:
                raise ValueError("invalid tokens")
            out = dict(zip([o.name for o in enc.get_outputs()], enc.run(None, {
                "tokens": np.array([ids],dtype=np.int64),
                "spk_id": np.array([self.cfg["voice_map"][SPEAKERS[role][voice]]],dtype=np.int64)})))
            mu_x, log_d, speaker = out["mu_x"], out["log_dur"], out["spk_dec"]
            dur = np.maximum(1, np.rint(np.exp(np.clip(log_d.flatten(),-5,5))).astype(int))
            frames = int(dur.sum())
            if not 2 <= frames <= 1800:
                raise ValueError("voice length out of range")
            mu = np.repeat(mu_x.reshape(-1,100), dur, axis=0).T[None,:,:].astype(np.float32)
            x = np.random.default_rng().standard_normal(mu.shape, dtype=np.float32)*np.float32(.667)
            t = np.linspace(0,1,7)
            t += self.cfg.get("sway_s",-.7)*(np.cos(.5*np.pi*t)-1+t)
            for a,b in zip(t[:-1],t[1:]):
                vel = dec.run(["vel"],{"x_t":x,"mu_y":mu,"t":np.array([a],dtype=np.float32),"spk_dec":speaker})[0]
                x += np.float32(b-a)*vel
            m = (np.clip(x,-4.5,4.5)*self.std+self.mean).astype(np.float32)
            out = dict(zip([o.name for o in voc.get_outputs()],voc.run(None,{"mel":m})))
            c = out["mag"].reshape(513,frames)*(out["cos_p"].reshape(513,frames)+1j*out["sin_p"].reshape(513,frames))
            blocks=np.fft.irfft(c,n=1024,axis=0)
            hann=.5-.5*np.cos(np.arange(1024)*2*np.pi/1024)
            y=np.zeros(1024+256*(frames-1))
            weight=np.zeros_like(y)
            for i, block in enumerate(blocks.T):
                a=i*256
                y[a:a+1024]+=block*hann
                weight[a:a+1024]+=hann*hann
            y=(y/np.maximum(weight,1e-8))[512:-512]
            y*=min(1,.9/max(.01,float(np.max(np.abs(y)))))
            fade=min(200,len(y)//4)
            if fade:
                y[:fade]*=np.linspace(0,1,fade)
                y[-fade:]*=np.linspace(1,0,fade)
            out=BytesIO()
            with wave.open(out,"wb") as f:
                f.setparams((1,2,int(self.cfg.get("sample_rate",24000)),0,"NONE","not compressed"))
                f.writeframes((np.clip(y,-1,1)*32767).astype("<i2").tobytes())
            return out.getvalue()
