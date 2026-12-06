import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createFlashlightSocial,readFlashlightSocialPacket,FLASHLIGHT_SOCIAL_TIMING as T} from '../son-cikis/flashlight-social.mjs';
const host='rm-room',guest='peer-x';
const stable=()=>createFlashlightSocial({random:()=>.5,chooseMode:key=>key.split(':')[0]});
const hits=new Map([['ignore:a',host],['counter:b',guest],['call:c',host],['attack:d',guest]]);
const advance=(policy,start,end,samples=hits)=>{let result;for(let t=start;t<=end;t+=50)result=policy.tick(t,samples);return result;};
test('the four stable modes take independent actions at the intended thresholds',()=>{
  const p=stable();
  let res=advance(p,0,T.counterAt);
  assert.deepEqual(Array.from(res.attacks),[['attack:d',guest]]);
  assert.deepEqual(res.counters,[{key:'counter:b',target:guest}]);
  assert.deepEqual(res.calls,[]);
  res=advance(p,T.counterAt+50,T.callAt);
  assert.deepEqual(res.calls,[{key:'call:c',target:host}]);
  assert.deepEqual(res.counters,[]);
  assert.deepEqual(p.snapshot(T.callAt).actors.map(({key,target,mode})=>[key,target,mode]),[
    ['counter:b',guest,'counter'],['call:c',host,'call']]);
  res=advance(p,T.callAt+50,4000);
  assert.equal(res.attacks.size,0);
  assert.deepEqual(res.calls,[]);
  assert.deepEqual(p.snapshot(10000),{actors:[]});
});
test('no re-roll or duplicate action if a beam switches victims; cooldown survives beam release',()=>{
  const p=stable(),beam=new Map([['counter:b',host]]);
  assert.equal(advance(p,0,850,beam).counters.length,1);
  const switched=new Map([['counter:b',guest]]);
  assert.equal(advance(p,900,2000,switched).counters.length,0);
  p.tick(2400,new Map());
  assert.equal(advance(p,2450,3300,switched).counters.length,0);
  p.tick(9300,new Map());
  assert.deepEqual(advance(p,9350,10200,switched).counters,[{key:'counter:b',target:guest}]);
});
test('calls can be suppressed by host constraints and are not retried in that encounter',()=>{
  const p=stable(),beam=new Map([['call:c',guest]]);
  advance(p,0,1900,beam);
  assert.deepEqual(p.tick(1950,beam,{allowCall:()=>false}).calls,[]);
  assert.deepEqual(advance(p,2000,3500,beam).calls,[]);
  assert.deepEqual(p.snapshot(3500),{actors:[]});
});
test('snapshot only accepts allowed data, deduplicates and rejects malformed identity/time',()=>{
  const valid={key:'queued-driver:7',target:guest,mode:'call',remaining:1234,age:9000};
  assert.deepEqual(readFlashlightSocialPacket({actors:[valid,valid,
    {...valid,key:'bad id'}, {...valid,key:'runner:8',remaining:Infinity},
    {...valid,key:'good',mode:'attack'}, {...valid,key:'good',remaining:3500}]}),
    {actors:[{key:valid.key,target:guest,mode:'call',remaining:1234,age:T.callFor-1234}]});
  assert.deepEqual(readFlashlightSocialPacket({actors:'invalid'}),{actors:[]});
});
test('default seed makes modes stable across encounters and samples every mode',()=>{
  const p=createFlashlightSocial({random:()=>.309});
  const keys=Array.from({length:300},(_,i)=>'npc:'+i);
  const initial=keys.map(p.mode);
  assert.equal(new Set(initial).size,4);
  assert.ok(initial.filter(mode=>mode==='ignore').length>70);
  assert.deepEqual(keys.map(p.mode),initial);
  p.reset();
  assert.deepEqual(keys.map(p.mode),initial);
});

test('ready-made prop GLBs are bundled unchanged with source credit',()=>{
  const dir=new URL('../son-cikis/assets/flashlight-social/',import.meta.url);
  for(const [file,n] of [['counter-torch.glb',37188],['caller-phone.glb',15180]]){
    const b=readFileSync(new URL(file,dir));
    assert.equal(b.toString('ascii',0,4),'glTF');
    assert.equal(b.length,n);
    assert.equal(b.readUInt32LE(8),n);
  }
  const credit=readFileSync(new URL('CREDITS.txt',dir),'utf8');
  assert.match(credit,/Quaternius.*CC0/s);
});
test('vehicle reactions can start sooner while pedestrians retain their normal window',()=>{
  const p=createFlashlightSocial({random:()=>.3,chooseMode:()=> 'counter'});
  const flags=new Map([['queued-driver:7',host],['customer:3',host]]);
  const paceFor=key=>key.startsWith('queued-driver:') ? .57 : 1;
  for(let t=0;t<500;t+=100)p.tick(t,flags,{paceFor});
  assert.deepEqual(p.tick(500,flags,{paceFor}).counters,[{key:'queued-driver:7',target:host}]);
  for(const t of [600,700,800])p.tick(t,flags,{paceFor});
  assert.deepEqual(p.tick(850,flags,{paceFor}).counters,[{key:'customer:3',target:host}]);
});
