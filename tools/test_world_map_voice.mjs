import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldMapVoice,isLocalTurkishMapVoice,WORLD_MAP_VOICE_GAP_MS} from '../son-cikis/world-map-voice.mjs';

class Utterance{
  constructor(text){this.text=text;}
}
const local={name:'Yerel Türkçe',lang:'tr-TR',localService:true};
const online={name:'Uzak Türkçe',lang:'tr-TR',localService:false,default:true};
function fixture({voices=[],clips=null,haveAudio=false,play=()=>Promise.resolve()}={}){
  let stamp=100,id=0,cancelled=0;
  const timers=new Map(),listeners=new Map(),spoken=[],assets=[],statuses=[];
  const synth={
    voices,
    speak(utterance){spoken.push(utterance);},
    cancel(){cancelled++;},
    getVoices(){return this.voices;},
    addEventListener(name,fn){listeners.set(name,fn);},
    removeEventListener(name,fn){if(listeners.get(name)===fn)listeners.delete(name);},
  };
  const clock={now:()=>stamp,advance(delta){
    stamp+=delta;
    for(const [key,{fn,at}] of timers)if(at<=stamp){timers.delete(key);fn();}
  }};
  const navigator=createWorldMapVoice({speechSynthesis:synth,SpeechSynthesisUtterance:Utterance,
    createAudio:haveAudio?()=>{const a={muted:false,paused:false,play(){return play(this);},pause(){this.paused=true;}};assets.push(a);return a;}:null,
    baseUrl:'https://my-game.example/son-cikis/',clips,
    onAvailability:status=>statuses.push(status),now:clock.now,
    setTimer:(fn,delay)=>{const key=++id;timers.set(key,{fn,at:stamp+delay});return key;},
    clearTimer:key=>timers.delete(key)
  });
  return {navigator,synth,spoken,clock,assets,statuses,listeners,cancels:()=>cancelled,timers};
}

test('only explicitly local Turkish voices speak; no language default or network fallback',async()=>{
  assert.ok(isLocalTurkishMapVoice(local));
  assert.equal(isLocalTurkishMapVoice(online),false);
  assert.equal(isLocalTurkishMapVoice({lang:'tr-TR'}),false);
  const a=fixture({voices:[{lang:'en-US',localService:true},online]});
  assert.equal(a.navigator.availability(),'unavailable');
  assert.equal(a.navigator.notify('start','Rota başladı.'),false);
  await Promise.resolve();
  assert.deepEqual(a.statuses,['unavailable']);
  a.synth.voices.push(local);
  a.listeners.get('voiceschanged')();
  assert.deepEqual(a.statuses,['unavailable','ready']);
  assert.equal(a.navigator.notify('start','Rota başladı.',{priority:'start'}),true);
  assert.equal(a.spoken[0].voice,local);
  assert.equal(a.spoken[0].lang,'tr-TR');
  a.navigator.dispose();
  assert.equal(a.listeners.size,0);
});

test('local recording wins and must resolve to a same-origin static audio URL',async()=>{
  const a=fixture({haveAudio:true,voices:[local],clips:{left:'./assets/navigation/left.mp3',
    right:'https://outside.example/unsafe.mp3',forward:'//outside.example/unsafe.mp3',
    arrive:'./endpoint?passedRoute=externally.mp3'}});
  const n=a.navigator;
  assert.equal(n.availability(),'ready');
  assert.equal(n.notify('turn-a','Sola dön.',{cue:'left'}),true);
  assert.equal(a.assets[0].src,'https://my-game.example/son-cikis/assets/navigation/left.mp3');
  assert.equal(a.spoken.length,0);
  assert.equal(n.notify('right-request','Sağa dön.',{cue:'right',priority:'urgent'}),true);
  assert.equal(a.assets.length,1);
  assert.ok(a.assets[0].paused);
  assert.equal(a.spoken[0].text,'Sağa dön.');
  n.notify('forward-request','Düz devam et.',{cue:'forward',priority:'urgent'});
  n.notify('arrival-request','Vardın.',{cue:'arrive',priority:'arrival'});
  assert.equal(a.assets.length,1);
  n.dispose();
});

test('urgent starts and arrivals cancel stale work; normal GPS prompts coalesce and respect cooldown',()=>{
  const a=fixture({voices:[local]});
  const n=a.navigator;
  assert.equal(n.notify('start','Rota başladı.',{priority:'start'}),true);
  assert.equal(n.notify('start','Rota başladı.',{priority:'start'}),false);
  assert.equal(n.notify('turn-1','İlk soldan dön.'),true);
  assert.equal(n.notify('turn-2','İkinci sağdan dön.'),true);
  a.spoken[0].onend();
  a.clock.advance(WORLD_MAP_VOICE_GAP_MS-5);
  assert.equal(a.spoken.length,1);
  a.clock.advance(5);
  assert.deepEqual(a.spoken.map(u=>u.text),['Rota başladı.','İkinci sağdan dön.']);
  n.notify('approach-3','Hedef yakında.');
  n.notify('arrive','Hedefe vardın.',{priority:'arrival'});
  assert.equal(a.cancels(),1);
  assert.equal(a.spoken.at(-1).text,'Hedefe vardın.');
  n.stop();
  a.clock.advance(30000);
  assert.equal(a.spoken.length,3,'no stale callbacks');
  assert.equal(a.cancels(),2);
  assert.equal(n.notify('start','Yeni rota başladı.',{priority:'start'}),true,'reset dedup for a new route');
  n.dispose();
});

test('failed file seeks only local fallback, and stale failures cannot interrupt newer clips',async()=>{
  let reject;
  const a=fixture({voices:[local],haveAudio:true,clips:{left:'/assets/left.mp3',right:'/assets/right.mp3'},
    play:audio=>audio.src.endsWith('/left.mp3')?new Promise((_,fail)=>{reject=fail;}):Promise.resolve()});
  a.navigator.notify('left-1','Sola dön.',{cue:'left'});
  const failedLater=a.assets[0].onerror;
  a.navigator.notify('right-1','Sağa dön.',{cue:'right',priority:'urgent'});
  reject(new Error('Late failure'));
  failedLater();
  await Promise.resolve();
  assert.equal(a.spoken.length,0);
  assert.equal(a.assets[1].paused,false);
  a.assets[1].onerror();
  assert.equal(a.spoken.length,1);
  assert.equal(a.spoken[0].voice,local);
  assert.equal(a.spoken[0].text,'Sağa dön.');
  a.navigator.dispose();
});

test('mute cancels sound, timeout stops interruptions, and old pending instructions are discarded',()=>{
  const a=fixture({voices:[local]});
  const n=a.navigator;
  n.notify('forward','Düz devam et.');
  n.notify('short','Az sonra sola dön.');
  a.clock.advance(10000);
  assert.equal(a.cancels(),1);
  assert.equal(a.spoken.length,1);
  n.notify('fresh','Şimdi sağa dön.');
  assert.equal(n.setEnabled(false),false);
  assert.equal(n.availability(),'muted');
  assert.equal(a.cancels(),2);
  assert.equal(n.notify('silent','Sessizde kal.'),false);
  assert.equal(n.setEnabled(true),true);
  assert.equal(n.availability(),'ready');
  assert.equal(n.notify('fresh','Yeni başlangıç.',{priority:'start'}),true);
  n.dispose();
  assert.equal(a.timers.size,0);
});

test('an unsupported file-only setup never invents speech',()=>{
  const a=fixture({haveAudio:true,voices:[online],clips:{forward:'./assets/forward.mp3'}});
  a.navigator.notify('line','Düz devam et.',{cue:'forward'});
  a.assets[0].onerror();
  assert.equal(a.spoken.length,0);
  assert.equal(a.navigator.availability(),'unavailable');
  assert.equal(a.navigator.notify('another','Devam et.',{cue:'forward'}),false);
  a.navigator.dispose();
});
