import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DESERT_STORIES_CLIPS} from '../son-cikis/desert-stories-clips.mjs';
import {createDesertStories,planDesertStories,desertStoryFrame,readDesertStoryPacket} from '../son-cikis/desert-stories.mjs';
const landmarks={stationStop:{x:1,z:2},storePosition:{x:80,z:9},storeRotation:Math.PI/4,entry:{x:100,z:130}};
const [bus,wall,home]=planDesertStories(landmarks);
function harness(opts={}){
  const actors=[], anim=[], poses=[];
  const api=createDesertStories({landmarks,
    createActor(ids,idx,id){
      const actor={position:{set(x,y,z){Object.assign(this,{x,y,z});}},rotation:{},userData:{},ids,idx,id};
      actors.push(actor);return actor;
    },
    setAnimation(a,clip){anim.push([a.idx,clip]);},
    pose(a,packet){poses.push([a.idx,packet]);},
    ...opts
  });
  return {api,actors,anim,poses};
}
const step=(a,seconds,witnesses,opt)=>{for(let i=0;i<seconds*4;i++)a.tick(.25,witnesses,witnesses?.[0],opt);};
test('three independent landmark-linked authored stories each get six banked spoken beats',()=>{
  assert.equal(new Set([bus.id,wall.id,home.id]).size,3);
  assert.equal(planDesertStories({stationStop:landmarks.stationStop}).length,1);
  for(const item of [bus,wall,home]){
    assert.equal(item.lines.length,6);
    assert.ok(item.duration>33&&item.duration<70);
    let prior=0;
    for(const {key,voice,at,duration} of item.lines){
      const clip=DESERT_STORIES_CLIPS[key][voice][0];
      assert.ok(clip.bank.includes(item.id));
      assert.equal(duration,clip.duration);
      assert.ok(at>prior);prior=at+duration;
      const file=new URL('../son-cikis/assets/station-scenery/voices/'+clip.bank+'.mp3',import.meta.url);
      const bytes=readFileSync(file);assert.ok(bytes.length>10000&&bytes.length<400000);
      assert.ok(bytes.subarray(0,3).toString()==='ID3'||bytes[0]===255);
    }
  }
});
test('witnesses start a single story; actors approach, gesture, depart, and do not repeat',()=>{
  const h=harness();
  step(h.api,2,[{x:-100,z:100}]);assert.equal(h.api.state(),null);
  step(h.api,1,[bus.center,wall.center]);assert.equal(h.api.state().sceneId,'last-bus');
  assert.ok(h.anim.some(([,clip])=>clip==='walk'));
  const p0={...h.actors[0].position};step(h.api,7,[bus.center,wall.center]);h.api.applyPoses();
  assert.notEqual(h.actors[0].position.x,p0.x);
  assert.ok(h.poses.some(([,f])=>f.looking||f.gesture!=='none'));
  assert.ok(h.poses.some(([,f])=>f.speaking&&f.jaw>0));
  step(h.api,Math.ceil(bus.duration)+3,[bus.center]);assert.equal(h.api.state(),null);assert.ok(h.api.snapshot().seen.includes(bus.id));
  step(h.api,1,[wall.center]);assert.equal(h.api.state().sceneId,wall.id);
});
test('guest cannot advance a new scene and late join shows same motion and active-line elapsed',()=>{
  const auth=harness(),guest=harness();
  step(guest.api,3,[bus.center],{guest:true});assert.equal(guest.api.state(),null);
  step(auth.api,12,[bus.center]);const packet=auth.api.snapshot();
  assert.ok(guest.api.sync(packet));guest.api.tick(0,[bus.center],bus.center,{guest:true});
  assert.equal(guest.api.state().sceneId,auth.api.state().sceneId);
  assert.ok(Math.abs(guest.api.state().elapsed-auth.api.state().elapsed)<=.001);
  const line=guest.api.timeline(bus.center).lines[0];assert.ok(line.anchor()?.y>1.4);
  assert.equal(guest.api.timeline(bus.center).listener,bus.center);
  assert.ok(guest.api.state().elapsed>line.at);
  assert.equal(guest.api.sync({...packet,serial:0,active:null}),false);
  assert.ok(guest.api.sync({serial:packet.serial+1,seen:[bus.id],active:null}));
  assert.equal(guest.api.state(),null);
});
test('deterministic inspect gesture targets the landmark; no malformed packets accepted',()=>{
  const line=wall.lines[0],mid=line.at+line.duration*.5;
  const f=desertStoryFrame(wall,mid,0);
  assert.equal(f.gesture,'listen');assert.equal(f.x,desertStoryFrame(wall,mid+.1,0).x);
  assert.equal(f.look,wall.pointOfInterest);
  assert.equal(desertStoryFrame(wall,wall.duration+1,1),null);
  for(const raw of [{},{serial:-1},{serial:1,active:{id:'arbitrary',ageMs:1}},
   {serial:1,active:{id:bus.id,ageMs:NaN}},{serial:1,active:{id:bus.id,ageMs:1e9}}])
     assert.equal(readDesertStoryPacket(raw),null);
  assert.deepEqual(readDesertStoryPacket({serial:1,seen:[bus.id,bus.id,'unknown'],active:null})?.seen,[bus.id]);
});
