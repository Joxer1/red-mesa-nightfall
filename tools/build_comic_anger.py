"""Offline Turkish dialogue sprites. Usage: build_comic_anger.py ENPE_TURBO_MODEL_DIRECTORY."""
import array, io, json, math, pathlib, subprocess, sys, tempfile, wave
import numpy as np
import onnxruntime as ort

ROOT=pathlib.Path(__file__).resolve().parents[1]/'son-cikis'
SEEDS={
 'blocked':["Ben yolumda, sen ortasında!","Burası yol, salon değil!","Korna çaldım, kapı değil!","Ehliyetim var, sabrım yok!"],
 'glare':["Far mı o, güneş mi?","Gözlerim tost oldu!","Kıs şunu, film çekmiyoruz!","Gözlük sipariş edeyim mi?"],
 'queue':["Sıra fosilleşti!","Depo boş, sabır da!","Bu hızla emekliyim!","Benzin mi, sıra numarası mı?"],
 'departure':["Pompanıza iyi uykular!","Benzin yok, ben de yokum!","Gidiyorum, sıram senin!","Bu sıraya çadır kurulur!"]
}
MARKET=[
"Barkod okundu mu, ben burada kök saldım.",
"Bir çikolata alacaktım, vardiyayı devraldım.",
"Fişime bekleme süresini de yazar mısınız?",
"Sıra ilerleyene kadar süt yoğurt oldu.",
"Ben geldim, sıra heykel gibi duruyor.",
"Kasa kaplumbağaysa haber verin, ona göre yürüyeyim.",
"Bu çikolata eridi, sabrım da. Ben kaçtım.",
"Sıram gelince beni emeklilikten çağırın.",
"Bir su alacaktım, çölü yürüyerek geçtim sanki.",
"Yahu fişi beklerken çay demledim kafamda.",
]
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
compact=lambda obj:json.dumps(obj,ensure_ascii=False,separators=(',',':'))

def mono_pcm(text, speaker='erkek_4', speed=1., max_s=4.8):
    original=enpe(text,speaker,speed)
    def convert(tempo):
        return subprocess.run(['ffmpeg','-nostdin','-v','error','-f','s16le','-ar',str(sr),'-ac','1',
            '-i','pipe:0','-af',f'atempo={tempo:.4f},volume=.94','-ar','24000','-f','s16le','pipe:1'],
            input=original,check=True,stdout=subprocess.PIPE).stdout
    frames=convert(max(1, min(2,len(original)/(sr*2*(max_s-.06)))))
    if len(frames)/48000>max_s+.02:raise ValueError('over-budget clip: '+text)
    return frames

def bank(path, clips):
    with tempfile.TemporaryDirectory() as td:
        wav_path=pathlib.Path(td)/'bank.wav'
        offsets={}; frames_at=0
        with wave.open(str(wav_path),'wb') as wav:
            wav.setparams((1,2,24000,0,'NONE','not compressed'))
            for key,frames in clips:
                count=len(frames)//2
                offsets[key]=(frames_at/24000,count/24000)
                wav.writeframes(frames);wav.writeframes(b'\0'*5760)
                frames_at+=count+2880
        subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(wav_path),'-codec:a','libmp3lame','-b:a','40k',str(path)],check=True)
        return offsets

clips=[]; meta={}
for group,lines in SEEDS.items():
    first=3 if group=='departure' else 4
    for i,text in enumerate(lines):
        key=group+'-'+str(i+first)
        speaker=("erkek_4","erkek_2","kadin_1","erkek_1")[i]
        pcm=mono_pcm(text,speaker,1.14,1.69 if group in ('blocked','glare') else 1.78)
        data=array.array('h');data.frombytes(pcm)
        levels=[]
        for pos in range(0,len(data),600): # Same 40 Hz envelope on all clients.
            window=data[pos:pos+600]
            rms=(sum(v*v for v in window)/len(window))**.5
            levels.append(min(35,round(35*math.sqrt(rms/8500))))
        meta[key]={'text':text,'gesture':i%3,'curve':''.join('0123456789abcdefghijklmnopqrstuvwxyz'[v] for v in levels)}
        clips.append((key,pcm))
traffic_path=ROOT/'assets/police-open/traffic-voices/comic-driver-v1.mp3'
for key,(at,duration) in bank(traffic_path,clips).items():
    meta[key].update({'at':round(at,5),'duration':round(duration,5)})
(ROOT/'comic-driver-clips.mjs').write_text('export const COMIC_DRIVER_CLIPS=Object.freeze('+compact(meta)+');\n',encoding='utf-8')

market={}
for sex,speaker in [('f','kadin_1'),('m','erkek_4')]:
    bank_name='market-queue-comedy-'+sex
    market_clips=[]
    for i,text in enumerate(MARKET):
        key='market_queue_depart_'+str(i+6)
        market_clips.append((key,mono_pcm(text,speaker,1.03,4.70)))
    for i,(key,(at,duration)) in enumerate(bank(ROOT/('assets/station-scenery/voices/'+bank_name+'.mp3'),market_clips).items()):
        market.setdefault(key,{})[sex]=[{'bank':bank_name,'text':MARKET[i],'at':round(at,5),'duration':round(duration,5)}]
(ROOT/'market-queue-comedy-clips.mjs').write_text('export const MARKET_QUEUE_COMEDY_CLIPS=Object.freeze('+compact(market)+');\n',encoding='utf-8')
