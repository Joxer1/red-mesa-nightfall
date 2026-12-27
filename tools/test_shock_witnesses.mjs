import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createWitnessPlanner,readWitnessPacket,witnessFrame,createShockWitnessView,witnessVoiceName} from '../son-cikis/shock-witnesses.mjs';
const actor=(key,x,z,model='trucker',visible=true)=>({key,model,rig:{position:{x,y:0,z},visible,parent:{}}});
test('host selects nearby visible adult customers, excludes victim, occlusion, busy and aliases',()=>{
  const victim=actor('shop:v',0,0),a=actor('walker:1',1,1),b=actor('queue:2',2,1,'barista'),c=actor('shop:c',3,1),far=actor('walker:7',20,0);
  const blocked=actor('walker:3',.9,0),busy=actor('queue:5',1.1,0),child=actor('walker:4',1.3,0,'schoolgirl');
  const alias={...a,key:'queue:dup'},hidden=actor('walker:5',1.2,0,'trucker',false),officer=actor('arrest-officer',1,0);
  const planner=createWitnessPlanner();
  const plan=planner.select(victim,[victim,a,b,c,far,blocked,busy,child,alias,hidden,officer],100,{blocked:(_,__,e)=>e===blocked,busy:e=>e===busy});
  assert.deepEqual(plan.actors.map(e=>e.key),['walker:1','queue:2','shop:c']);
  assert.equal(plan.actors[0].mode,'phone');assert.equal(plan.actors[1].gender,'f');
  assert.equal(plan.actors.filter(e=>e.voice).length,1);
  assert.equal(planner.select(victim,[a,b,c],200),null);
  const later=planner.select(victim,[a,b,c],8800);
  assert.equal(later.actors[1].mode,'phone');assert.notEqual(later.actors[0].mode,'phone');assert.equal(later.actors[1].voice,true);assert.equal(later.actors[0].voice,false);
});
test('network packet is bounded, copied, adult-only key schema, validated against duplicate and malicious values',()=>{
  const raw={id:3,target:[1,0,2],actors:[{key:'shop:1',gender:'f',mode:'phone',delay:0,voice:true,arm:'left'},
    {key:'shop:1',gender:'f',mode:'shock',delay:1,voice:true,arm:'right'},
    {key:'walker:2',gender:'m',mode:'shock',delay:170,voice:true,arm:'right'},
    {key:'walker:3',gender:'f',mode:'panic',delay:0,voice:true,arm:'right'}]};
  let p=readWitnessPacket(raw);assert.equal(p.actors.length,2);assert.equal(p.actors[1].voice,false);assert.notEqual(p.target,raw.target);
  assert.equal(readWitnessPacket({...raw,target:[Infinity,0,0]}),null);
  assert.equal(readWitnessPacket({...raw,id:-1}),null);
  assert.equal(readWitnessPacket({...raw,actors:[{...raw.actors[0],delay:9999}]}),null);
});
test('recoil, phone raise, two shutter beats and smooth exit have finite timing',()=>{
  assert.equal(witnessFrame(-1,'phone'),null);
  assert(witnessFrame(180,'shock').jump>.5);
  assert.equal(witnessFrame(100,'phone').phone,false);
  assert.equal(witnessFrame(1300,'phone').phone,true);
  assert.equal(witnessFrame(2240,'phone').flash,1);
  assert.equal(witnessFrame(3420,'phone').shot,3.42);
  assert.equal(witnessFrame(2240,'panic').flash,0);
  assert.equal(witnessFrame(6180,'phone').phone,false);
  assert.equal(witnessFrame(6200,'phone'),null);
  const victim=actor('shop:v',0,0),w=actor('walker:1',1,0),p=createWitnessPlanner();
  assert.equal(p.select(victim,[w],100).actors[0].mode,'phone');
  assert.equal(p.select(victim,[w],9000).actors[0].mode,'phone');
});
test('new photographer lines alternate deterministically; integration uses host packet and render restore',()=>{
  const base=new URL('../son-cikis/assets/station-scenery/shock-witnesses/',import.meta.url);
  const manifest=JSON.parse(readFileSync(new URL('SOURCES.json',base)));
  assert.equal(manifest.clips.length,7);
  assert.equal(witnessVoiceName('phone','m',1),'witness-photo-trafo-m');
  assert.equal(witnessVoiceName('phone','m',2),'witness-photo-karim-m');
  assert.equal(witnessVoiceName('phone','f',2),'witness-photo-trafo-f');
  for(const name of ['witness-photo-trafo-m','witness-photo-trafo-f','witness-photo-karim-m']){
    assert(manifest.clips.some(x=>x.filename===name+'.mp3'));assert(readFileSync(new URL(name+'.mp3',base)).length>10000);
  }
  for(const kind of ['phone','shock'])for(const gender of ['m','f']){
    const file='witness-'+kind+'-'+gender+'.mp3';
    assert(manifest.clips.some(x=>x.filename===file));
    assert(readFileSync(new URL(file,base)).length>10000);
  }
  const main=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(main,/if\(witnesses\)shockWitnesses.begin\(witnesses,now,entries\)/);
  assert.match(main,/type:'torch-zap',key:e.key,second,short,origin:origin.toArray\(\),witnesses/);
  assert.match(main,/shockWitnesses.begin\(message.witnesses,now,shockEntries\(\)\)/);
  assert.match(main,/shockWitnesses.hide\(\);comic.restore\(\)/);
});
test('real Three scene keeps original rigs; props follow wrists and are cleaned on timeout/reset', {skip:!process.env.THREE_MODULE_DIR},async()=>{
  const {pathToFileURL}=await import('node:url');
  const T=await import(pathToFileURL(process.env.THREE_MODULE_DIR+'/build/three.module.js'));
  const scene=new T.Scene(),rig=new T.Group(),head=new T.Bone(),hips=new T.Bone(),arm=new T.Bone(),fore=new T.Bone(),hand=new T.Bone(),phone=new T.Group();
  head.position.y=1.5;hips.position.y=.9;arm.position.set(-.2,1.3,0);fore.position.set(-.2,-.17,0);hand.position.set(-.2,-.17,0);
  rig.add(head,hips,arm);arm.add(fore);fore.add(hand);scene.add(rig);
  const bones={head,hips,rightarm:arm,rightforearm:fore,righthand:hand};
  const view=createShockWitnessView(T,{scene,phoneModel:()=>phone,bonesOf:()=>bones,solve:()=>{},hold:()=>{},
    listener:()=>new T.Vector3(0,0,0),context:()=>null,createMark:()=>new T.Sprite(new T.SpriteMaterial())});
  const packet={id:1,target:[1,0,2],actors:[{key:'walker:1',mode:'phone',gender:'m',delay:0,voice:true,arm:'right'}]};
  assert(view.begin(packet,0));assert(!view.begin(packet,100));
  view.draw(1500,[{key:'walker:1',rig}]);let prop=scene.children.find(o=>o.name==='Witness photo phone');
  assert(prop?.visible);assert(prop.position.distanceTo(hand.getWorldPosition(new T.Vector3()))<.06);
  assert(view.isActing(rig,1500));
  // Walk yaw near the ±π branch may oscillate, but the phone actor has one settled heading.
  const stable=rig.rotation.y;view.hide();assert(!prop.visible);rig.rotation.y=Math.PI-.05;view.draw(2250,[{key:'walker:1',rig}]);assert(prop.visible);
  assert(Math.abs(rig.rotation.y-stable)<1e-8);rig.rotation.y=-Math.PI+.05;view.draw(2300,[{key:'walker:1',rig}]);assert(Math.abs(rig.rotation.y-stable)<1e-8);
  rig.userData.shockUntil=4500;view.draw(3000,[{key:'walker:1',rig}]);assert(!prop.visible);
  view.draw(6300,[{key:'walker:1',rig}]);assert.equal(view.active.size,0);assert.deepEqual(scene.children,[rig]);
  view.reset();assert(view.begin(packet,8000));
});
