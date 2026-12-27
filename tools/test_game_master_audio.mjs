import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createGameMasterMixer,MASTER_VOLUME_KEY} from '../son-cikis/game-master-audio.mjs';

function storage(initial=null){
 let saved=initial;
 return {getItem:k=>{assert.equal(k,MASTER_VOLUME_KEY);return saved;},
  setItem(k,v){assert.equal(k,MASTER_VOLUME_KEY);saved=v;},read:()=>saved};
}
function context(){
 let connects=0;const ctx={state:'running',destination:{terminal:true},createGain(){return {gain:{value:1},context:ctx,connect(node){assert.equal(node,ctx.destination);connects++;}}}};
 return {ctx,connections:()=>connects};
}

test('one master bus per registered game context; only game destinations scale',()=>{
 const m=createGameMasterMixer(),a=context(),b=context(),voice=context();
 const bus=m.register(a.ctx),radio=m.register(b.ctx);
 assert.equal(m.register(a.ctx),bus);
 assert.equal(m.destination(a.ctx),bus);assert.equal(m.destination(b.ctx),radio);
 assert.equal(m.destination(voice.ctx),voice.ctx.destination);
 assert.equal(a.connections(),1);assert.equal(b.connections(),1);assert.equal(voice.connections(),0);
 for(const [level,gain] of [[0,0],[50,.5],[100,1]]){
  assert.equal(m.setLevel(level),level);assert.equal(bus.gain.value,gain);assert.equal(radio.gain.value,gain);
 }
});
test('existing music/category gain remains independent; HTML media keeps baseline and unmutes/restores',()=>{
 const m=createGameMasterMixer(),clip={volume:1,muted:false},radio={volume:1,muted:false},alreadyMuted={volume:1,muted:true};
 m.mediaVolume(clip,.72);m.mediaVolume(radio,1);m.mediaVolume(alreadyMuted,.4);
 assert.equal(clip.volume,.72);assert.equal(radio.volume,1);
 m.setLevel(0);assert.equal(clip.volume,0);assert.equal(radio.volume,0);assert.equal(clip.muted,true);
 m.setLevel(50);assert.equal(clip.volume,.36);assert.equal(radio.volume,.5);assert.equal(clip.muted,false);
 m.mediaVolume(clip,.4);assert.equal(clip.volume,.2); // updated distance gain isn't scaled twice
 m.setLevel(100);assert.equal(clip.volume,.4);assert.equal(radio.volume,1);assert.equal(alreadyMuted.muted,true);
});
test('persisted master setting applies to new sources after reload, including 0%',()=>{
 const s=storage(),m=createGameMasterMixer({storage:s});
 assert.equal(m.setLevel(0),0);assert.equal(s.read(),'0');
 const next=createGameMasterMixer({storage:s}),c=context(),clip={muted:false};
 assert.equal(next.level(),0);assert.equal(next.register(c.ctx).gain.value,0);
 next.mediaVolume(clip,.8);assert.equal(clip.volume,0);assert.equal(clip.muted,true);
 next.setLevel(50);assert.equal(clip.volume,.4);assert.equal(next.scaled(.92),.46);
 assert.equal(createGameMasterMixer({storage:s}).level(),50);
 next.setLevel(100);assert.equal(clip.volume,.8);assert.equal(clip.muted,false);
 assert.equal(createGameMasterMixer({storage:storage('garbage')}).level(),100);
 assert.equal(createGameMasterMixer({storage:storage('150')}).level(),100);
 assert.equal(createGameMasterMixer({storage:storage('-20')}).level(),0);
});
test('master control is wired in settings and every direct gameplay audio connection goes to master output',()=>{
 const src=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 assert.match(src,/id="game-master-volume" type="range" min="0" max="100"/);
 assert.match(src,/gameMasterAudio\.setLevel\(Number\(gameMasterVolume\.value\)\)/);
 assert.match(src,/registerGameAudioContext\(punchAudioContext\)/);
 assert.match(src,/gameMusic\.setLevel\(/);
 assert.match(src,/setNpcVoiceEnabled\(/);
 const files=['index.html','forecourt.js','shelf-feedback.mjs','stink-comedy.mjs','market-delivery.mjs','cozy-music.mjs','gas-comedy.mjs','shock-witnesses.mjs','station-traffic.mjs','camp-foley.mjs','surface-audio.mjs','comic-impact.mjs','traffic-skid-crash.mjs','police-response.mjs','effect-audio.mjs','assets/station-scenery/red-car-audio.mjs','assets/station-scenery/npc-dialogue.mjs','assets/station-scenery/red-car-controls-cues.mjs'];
 for(const file of files){
   const text=readFileSync(new URL('../son-cikis/'+file,import.meta.url),'utf8');
   assert.doesNotMatch(text,/\.connect\([^\n;]*\b(?:ctx|context|audio|a|ac)\.destination\b/,file);
   assert.match(text,/gameAudioDestination\(/,file);
 }
 for(const file of ['customer-phone.mjs','vehicle-dealership.mjs','flashlight-emergency.mjs','world-map-voice.mjs','forecourt.js','index.html']){
  const text=readFileSync(new URL('../son-cikis/'+file,import.meta.url),'utf8');
  assert.match(text,/setGameMediaVolume\(/,file);
 }
 const voice=readFileSync(new URL('../son-cikis/assets/station-scenery/room-chat.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(voice,/gameMasterAudio|setGameMediaVolume|gameAudioDestination/);
});

test('a native-volume-locked media element routes once through an unlocked game context',()=>{
 const m=createGameMasterMixer(),clip={muted:false,get volume(){return 1;},set volume(_v){}},outputs=[];
 const ctx={state:'running',destination:{terminal:true},
   createGain(){return {gain:{value:1},context:ctx,connect(to){outputs.push(to);}};},
   createMediaElementSource(element){assert.equal(element,clip);return {connect(to){outputs.push(to);}};}};
 const bus=m.register(ctx);m.setLevel(50);m.mediaVolume(clip,.6);
 assert.equal(outputs.length,3);assert.equal(outputs[1].gain.value,.6);assert.equal(outputs[2],bus);
 assert.equal(bus.gain.value,.5);
 m.setLevel(0);assert.equal(clip.muted,true);assert.equal(bus.gain.value,0);
 m.setLevel(100);assert.equal(clip.muted,false);assert.equal(bus.gain.value,1);assert.equal(outputs.length,3);
 m.mediaVolume(clip,.2);assert.equal(outputs[1].gain.value,.2);assert.equal(outputs.length,3);
});
