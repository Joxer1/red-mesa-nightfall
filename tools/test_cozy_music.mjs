import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameMusic,gameMusicGain} from '../son-cikis/cozy-music.mjs';

const settle=()=>new Promise(r=>setImmediate(r));
const fakeAudio=()=>{
  const sources=[],targets=[];
  const context={
    state:'running',currentTime:0,destination:{},
    createBufferSource(){return {
      connect(){},disconnect(){},
      start(...args){this.started=args;sources.push(this);},
      stop(){this.stopped=true;}
    };},
    createGain(){return {connect(){},disconnect(){},gain:{
      value:0,cancelAndHoldAtTime(){},setTargetAtTime(value,at,time){targets.push([value,at,time]);}
    }};}
  };
  return {context,sources,targets};
};

test('music is lazy, loops and smoothly ducks beneath active dialogue',async()=>{
  const {context,sources,targets}=fakeAudio();
  let loads=0;
  const m=createGameMusic({getAudio:()=>context,load:()=>{loads++;return {duration:76};}});
  m.tick(0);await settle();assert.equal(loads,0);
  m.tick(200,{playing:true});await settle();assert.equal(loads,1);
  m.tick(310,{playing:true});assert.equal(sources.length,1);
  assert.equal(sources[0].loop,true);
  m.tick(420,{playing:true,dialogue:true});m.tick(530,{playing:true,dialogue:true});
  m.tick(650,{playing:true});assert.equal(targets.length,3);
  assert.equal(targets[1][0],gameMusicGain(28,true));
  assert.ok(targets[1][2]<targets[2][2]);
  m.tick(800,{hidden:true});assert.equal(sources[0].stopped,true);
});
test('music volume is local; zero pauses and later resumes position',async()=>{
  const {context,sources,targets}=fakeAudio();
  const local=new Map([['son-cikis.music-level.v1','0']]);
  const storage={getItem:key=>local.get(key),setItem:(key,value)=>local.set(key,value)};
  const m=createGameMusic({getAudio:()=>context,storage,load:()=>({duration:76})});
  assert.equal(m.level(),0);m.tick(0,{playing:true});
  await settle();assert.equal(sources.length,0);
  m.setLevel(112);assert.equal(m.level(),100);
  m.tick(110,{playing:true});await settle();
  m.tick(220,{playing:true});
  context.currentTime=7.4;
  m.setLevel(0);m.tick(320,{playing:true});m.tick(1340,{playing:true});
  assert.equal(sources[0].stopped,true);assert.equal(targets.at(-1)[0],0);
  m.setLevel(20);m.tick(1450,{playing:true});
  assert.deepEqual(sources[1].started,[0,7.4]);
  assert.equal(local.get('son-cikis.music-level.v1'),'20');
});
test('fallback is silent with unsupported or blocked audio and retries errors sparingly',async()=>{
  const {context,sources}=fakeAudio();let loads=0;
  const m=createGameMusic({getAudio:()=>context,load:()=>{loads++;throw Error('network');}});
  context.state='suspended';m.tick(0,{playing:true});await settle();
  assert.equal(loads,0);
  context.state='running';m.tick(100,{playing:true});await settle();
  m.tick(25000,{playing:true});await settle();
  assert.equal(loads,1);assert.equal(sources.length,0);
  m.tick(45200,{playing:true});await settle();assert.equal(loads,2);
});
