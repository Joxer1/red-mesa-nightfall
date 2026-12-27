import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {createComicEffects,findShockTarget} from '../son-cikis/comic-impact.mjs';
import {createQueueDisputes,createMarketFight} from '../son-cikis/market-fight.mjs';
import {selectNpcClip} from '../son-cikis/assets/station-scenery/npc-dialogue.mjs';
import {trafficDriverLine} from '../son-cikis/station-traffic.mjs';
import {trafficSpeechDuration} from '../son-cikis/station-speech.mjs';

test('torch allows close, offset, extended and prone targets, excluding walls and spent targets',()=>{
  const actor={x:0,y:0,z:0,yaw:0};
  const target=(x,z)=>({model:'trucker',rig:{visible:true,parent:{},position:{x,y:0,z}}});
  const pick=e=>findShockTarget(actor,[e],()=>false);
  for(const e of [target(.9,-.35),target(1.6,-1.4),target(.1,-4.51),{...target(1,.5),ground:{x:.3,z:-.45}}]){
    assert.equal(pick(e),e);
    assert.equal(findShockTarget(actor,[e],()=>true),null);
    assert.equal(pick({...e,unavailable:true}),null);
  }
  for(const e of [target(0,1),target(0,-4.8),{...target(0,-2),model:'schoolgirl'}])assert.equal(pick(e),null);
});
test('one roll per pair and a 65 second break, no students',()=>{
  let rolls=0;
  const picker=createQueueDisputes(()=>++rolls===1?.8:.1);
  const person=key=>({key,model:'barista',rig:{position:{distanceTo:()=>1.15}}});
  const a=person('a'),b=person('b'),c=person('c');
  assert.equal(picker.pick([a,{...b,model:'student'}],0),null);
  assert.equal(picker.pick([a,b],1),null);
  assert.equal(picker.pick([b,a],5000),null);assert.equal(rolls,1);
  assert.deepEqual(picker.pick([b,c],5010).keys,['b','c']);
  assert.equal(picker.pick([a,c],68000),null);
  assert(picker.pick([a,c],70010));
});
test('adult dispute lines and road clips have speech timing and shipped recordings',()=>{
  for(const voice of ['m','f']){
    for(const key of ['fight_line','fight_reply']){
      const clip=selectNpcClip({key,voice});
      assert.ok(clip.duration>3&&clip.bank.endsWith('-'+voice));
      assert.ok(readFileSync(new URL('../son-cikis/assets/station-scenery/voices/'+clip.bank+'.mp3',import.meta.url)).length>30000);
    }
    const key='road-'+voice;
    assert.ok(trafficDriverLine(key)&&trafficSpeechDuration(key)>3);
    assert.ok(readFileSync(new URL('../son-cikis/assets/police-open/traffic-voices/'+key+'.mp3',import.meta.url)).length>30000);
  }
});
test('rear-facing grounded actor and witness never alternate direction across render/restore', {skip:!process.env.THREE_MODULE_DIR},async()=>{
  const T=await import(pathToFileURL(process.env.THREE_MODULE_DIR+'/build/three.module.js'));
  const scene=new T.Scene(),rig=new T.Group(),other=new T.Group(),hips=new T.Bone(),head=new T.Bone();
  scene.add(rig,other);rig.add(hips);hips.add(head);hips.position.y=.9;head.position.y=.7;
  rig.rotation.y=2.81;other.rotation.y=-2.9;other.position.x=1.15;
  const opts={scene,bonesOf:r=>r===rig?{hips,head}:{},solve:()=>{},listener:()=>new T.Vector3(),context:()=>null,voiceEnabled:()=>false};
  const fx=createComicEffects(T,opts),camera=new T.PerspectiveCamera();
  const people=[{rig,key:'queue:1',model:'cashier'},{rig:other,key:'shop:1',model:'office-worker'}];
  fx.begin(people[0],false,rig.position.clone(),0);
  let mark;
  for(let i=0;i<100;i++){
    rig.rotation.y=2.81;fx.draw(2400+i*16,camera);
    const p=head.getWorldPosition(new T.Vector3());
    mark??=p;assert(p.distanceTo(mark)<1e-6);fx.restore();
    assert.deepEqual(rig.rotation.toArray(),[0,2.81,0,'XYZ']);
  }
  fx.clear();
  const fight=createMarketFight(T,{...opts,hold:fx.hold});
  fight.sync({id:1,keys:people.map(e=>e.key),age:1},people,5000);
  fight.draw(5500);fx.restore();assert.equal(fight.packet(5500).age,1.5);
  assert.equal(other.rotation.y,-2.9);
  assert.equal(fight.timeline(rig.position,5500).lines[1].voice,'f');
  rig.userData.shockUntil=9000;fight.update(5600,people);
  assert.equal(fight.active,false);assert.equal(other.userData.fightUntil,0);
  assert.deepEqual(scene.children,[rig,other]);
});
