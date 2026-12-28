"""Build one compact synthetic Turkish cartoon voice bank. No network at runtime.
Usage: python tools/build_vacuum_voice.py <Enpe Turbo6 ONNX directory>
Apache-2.0 Enpe source pinned in the asset credits. No real voice cloning.
"""
import json, pathlib, subprocess, sys, tempfile, wave
import numpy as np
import onnxruntime as ort

ROOT=pathlib.Path(__file__).resolve().parents[1]/'son-cikis'
LINES={
    'ready': ["Şarj tamam patron! Gazım yerinde.", "Emrine amadeyim patron. Burnunu kapa!"],
    'capture': ["Höp! Midem bayram etti.", "Bir lokma daha. Oh be!"],
    'fire': ["Afiyet olsun dünya!", "Kaka kargosu yolda!"],
    'final': ["Depom boş patron, tekrar uçalım!", "Pil bitti! Gaz ikmali şart."],
}
# Adapted from the official Enpe AI TTS demo (Apache-2.0):
# https://huggingface.co/spaces/Enpeai/enpe-ai-tts-demo
model=pathlib.Path(sys.argv[1]); cfg=json.loads((model/'config.json').read_text())
options=ort.SessionOptions();options.intra_op_num_threads=3;options.inter_op_num_threads=1
enc,dec,voc=(ort.InferenceSession(str(model/(name+'.onnx')),options,providers=['CPUExecutionProvider'])
             for name in ('encoder','decoder_step','vocos_spec'))
vocab={c:i for i,c in enumerate(cfg['vocab'])}
mean=np.asarray(cfg['mel_mean'],dtype=np.float32)[None,:,None]
std=np.asarray(cfg['mel_std'],dtype=np.float32)[None,:,None]
sr=cfg.get('sample_rate',24000)
rng=np.random.default_rng(8804)
sway=cfg.get('sway_s',-.7)
u=np.linspace(0,1,7,dtype=np.float32)
times=u+sway*(np.cos(.5*np.pi*u)-1+u)
times[0],times[-1]=0,1
hann=.5*(1-np.cos(2*np.pi*np.arange(1024)/1024))

def enpe(text,speaker,speed):
    text=text.replace('I','ı').replace('İ','i').lower()
    ids=np.array([[vocab[c] for c in text if c in vocab]],dtype=np.int64)
    mu,logdur,spk=enc.run(['mu_x','log_dur','spk_dec'],{'tokens':ids,'spk_id':np.array([cfg['voice_map'][speaker]],dtype=np.int64)})
    dur=np.maximum(1,np.rint(np.exp(logdur.flatten())/speed)).astype(int)
    target=np.repeat(mu.reshape(-1,100),dur,axis=0).T[None].copy()
    x=rng.normal(0,.667,target.shape).astype(np.float32)
    for step,(time,nex) in enumerate(zip(times,times[1:])):
        v=dec.run(['vel'],{'x_t':x,'mu_y':target,'t':np.array([time],dtype=np.float32),'spk_dec':spk})[0]
        x+=np.float32(nex-time)*v
    mag,cp,sp=voc.run(['mag','cos_p','sin_p'],{'mel':np.clip(x,-4.5,4.5)*std+mean})
    spectra=(mag.reshape(513,-1)*(cp.reshape(513,-1)+1j*sp.reshape(513,-1))).T
    frames=np.fft.irfft(spectra,n=1024)*hann
    count=len(frames); out=np.zeros(1024+max(0,count-1)*256); w=np.zeros_like(out)
    for i,frame in enumerate(frames):
        a=i*256;out[a:a+1024]+=frame;w[a:a+1024]+=hann*hann
    pcm=out[512:-512]/np.maximum(1e-8,w[512:-512])
    pcm=np.tanh(pcm*.95*min(1,.92/max(np.max(abs(pcm)),1e-7)))/np.tanh(.95)
    if len(pcm)>400:
      pcm[:140]*=np.linspace(0,1,140);pcm[-260:]*=np.linspace(1,0,260)
    clip=np.clip(pcm,-1,1)
    if max(abs(clip),default=0)<.02: raise ValueError('silent clip: '+text)
    return (clip*32767).astype('<i2').tobytes()

target=ROOT/'assets'/'station-scenery'/'cartoon-vacuum'/'voice-bank.mp3'
meta={}
with tempfile.TemporaryDirectory() as d:
    src=pathlib.Path(d)/'bank.wav'
    with wave.open(str(src),'wb') as bank:
        bank.setparams((1,2,24000,0,'NONE','not compressed'))
        samples=0
        for kind,lines in LINES.items():
            meta[kind]=[]
            for text in lines:
                raw=enpe(text,'erkek_4',1.045)
                # A very mild comic speed-up, not an unintelligible high pitch.
                raw=subprocess.run(['ffmpeg','-nostdin','-v','error','-f','s16le','-ar',str(sr),'-ac','1',
                    '-i','pipe:0','-af','highpass=f=95,lowpass=f=10000,atempo=1.08,volume=0.85','-ar','24000',
                    '-f','s16le','pipe:1'],input=raw,check=True,stdout=subprocess.PIPE).stdout
                pcm=np.frombuffer(raw,dtype='<i2').astype(np.float32)/32768
                # 25 Hz local mouth amplitude. Explicit silence remains zero.
                rms=np.array([np.sqrt(np.mean(pcm[i:i+960]**2)) for i in range(0,len(pcm),960)])
                scale=max(.02,float(np.quantile(rms,.90)))
                mouth=np.rint(np.clip((rms-.012)/scale*1.15,0,1)*100).astype(int).tolist()
                assert 0.65<len(pcm)/24000<4.8 and np.max(np.abs(pcm))>.04 and max(mouth)>65,text
                meta[kind].append(dict(text=text,at=round(samples/24000,6),duration=round(len(pcm)/24000,6),mouth=mouth))
                bank.writeframes(raw);bank.writeframes(b'\0'*9600)
                samples+=len(pcm)+4800
    subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(src),'-codec:a','libmp3lame','-b:a','48k',str(target)],check=True)
(ROOT/'vacuum-voice-clips.mjs').write_text(
 'export const VACUUM_VOICE_CLIPS=Object.freeze('+json.dumps(meta,ensure_ascii=False,separators=(',',':'))+');\n',
 encoding='utf-8')
print(target, target.stat().st_size, 'bytes')
