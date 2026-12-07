import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {hingedDoorCoordinates,hingedDoorReach,hingedDoorWrist,hingedDoorArmRoute,hingedDoorPushesAway,hingedDoorPushWrist,doorRetreatFit,createDoorEyeFollower} from '../son-cikis/hinged-door-pose.mjs';
import {manualDoorFrame,manualDoorRetreat,manualDoorSweepClear,manualDoorStanceFrame,makeManualDoorStance,readManualDoorMoves} from '../son-cikis/rig-contact.mjs';

function sampleDoor(angle,dimensions={span:.90,grab:[.83,.10,.048]},yaw=0){
  const room=new THREE.Group(), frame=new THREE.Group(),hinge=new THREE.Group();
  room.position.set(12,.02,-20);room.rotation.y=yaw;room.add(frame);
  frame.scale.set(1.21,.93,1);frame.add(hinge);hinge.position.set(-.46,.9,-.04);
  const spec={angle,...dimensions};
  return {hinge,spec,at:(side,t)=>hingedDoorCoordinates(THREE,hinge,spec,side,t)};
}

test('both grip points follow real handle rigidly on rotated and scaled staff and exterior-house leaves',()=>{
  for(const angle of [1.658063,-Math.PI*.52])for(const yaw of [0,Math.PI*.5,2.41])for(const side of [1,-1]){
    const door=sampleDoor(angle,undefined,yaw);
    for(let i=0;i<=36;i++){
      const f=i/36,shape=door.at(side,f),{hinge,spec}=door;
      hinge.rotation.y=angle*f;
      const mark=hinge.localToWorld(new THREE.Vector3(spec.grab[0],spec.grab[1],spec.grab[2]*side));
      assert(shape.center.distanceTo(mark)<1e-8,'hand grip cannot drift off the physical handle');
      assert(shape.outward.dot(shape.center.clone().sub(door.at(-side,f).center))>.05);
      assert(Math.abs(shape.outward.length()-1)<1e-10);
      const same=hinge.localToWorld(new THREE.Vector3(spec.span,0,0));
      assert(shape.tip.distanceTo(same)<1e-8,'collider and visible leaf tips stay aligned');
    }
  }
});
test('wrist solves back from palm, not a detached hand aimed at or beyond the hardware',()=>{
 const d=sampleDoor(1.658,undefined,1.44);
 let prev;
 for(let i=0;i<=100;i++){
  const f=i/100,grip=d.at(-1,f),approach=grip.hinge.clone().add(new THREE.Vector3(.87,1.22,-.71));
  const {wrist,rotation}=hingedDoorWrist(THREE,{...grip,approach});
  assert(wrist.clone().add(new THREE.Vector3(0,-.029,-.105).applyQuaternion(rotation)).distanceTo(grip.center)<1e-8);
  if(prev)assert(prev.angleTo(rotation)<.15);
  prev=rotation;
 }
 assert.equal(hingedDoorReach(1,.48,.67),1);
 assert(hingedDoorReach(1,.67,.67)>.75);
 assert.equal(hingedDoorReach(1,.82,.67),0);
});
test('home opening away from furniture uses one collision-safe same-side move for host and observers',()=>{
  const hinge={x:-.65,z:0},center={x:0,z:0},normal={x:0,z:1};
  const leafAt=t=>({hinge,tip:{x:hinge.x+1.28*Math.cos(t*1.63),z:1.28*Math.sin(t*1.63)}});
  const handleAt=t=>({x:hinge.x+1.11*Math.cos(t*1.63),z:1.11*Math.sin(t*1.63)});
  const start={x:.45,z:.39};
  const blocked=(x,z)=>x<-.13&&z>.5&&z<1.7;
  const options={leafAt,radius:.30,diagonal:true,opening:true,fit:path=>doorRetreatFit(path,handleAt,true)};
  const path=manualDoorRetreat(start,center,normal,1,blocked,options);
  assert(path);
  assert(manualDoorSweepClear(path,leafAt,.30,true));
  const host={actor:'p1',at:1600,id:9,side:1,open:true,elapsed:420,retreat:path,stance:makeManualDoorStance(start,Math.PI/2,handleAt(0),path)};
  const guest=readManualDoorMoves({home:host},null,5420).home;
  assert.deepEqual(guest.retreat,path);
  for(let i=0;i<=21;i++){
   const t=i*50,f=manualDoorFrame('home',1600+t,host),g=manualDoorFrame('home',5000+t,guest);
   assert.deepEqual(f,g);
   const a=manualDoorStanceFrame(host,f.t),b=manualDoorStanceFrame(guest,g.t);
   assert.deepEqual(a,b);
   assert(a.z>=start.z&&path.z1>=.55);
   assert(!blocked(a.x,a.z));
  }
});

test('short walk and lean serialize before an inward close without crossing the sill',async()=>{
  const {planHingedDoorApproach,manualDoorLeanForGrip}=await import('../son-cikis/hinged-door-pose.mjs');
  const {DOOR_APPROACH_MS,manualDoorDuration}=await import('../son-cikis/rig-contact.mjs');
  const center={x:0,z:0},normal={x:0,z:1},start={x:-.04,z:-.62};
  const handle={x:-.66,y:1.03,z:1.12};
  const blocked=(x,z)=>Math.abs(x)>.43&&z>-.18;
  const finish=pos=>{
    const lean=manualDoorLeanForGrip(pos,handle,0);
    if(lean===null)return null;
    const retreat=manualDoorRetreat(pos,center,normal,-1,blocked,{diagonal:true});
    return retreat?{retreat,lean}:null;
  };
  const plan=planHingedDoorApproach({start,center,normal,side:-1,handle,blocked,finish});
  assert.ok(plan&&plan.lean>0&&plan.approach.z1<0&&plan.approach.z1>start.z);
  const {approach,lean,retreat}=plan;
  const end={x:approach.x1,z:approach.z1};
  const row={id:1,actor:'visitor',open:false,side:-1,elapsed:325,approach,lean,retreat,
    stance:makeManualDoorStance(end,0,handle,retreat)};
  const host={...row,at:1000};
  const guest=readManualDoorMoves({home:row},null,3325).home;
  assert.equal(manualDoorDuration('home',host),1050+DOOR_APPROACH_MS);
  for(let t=0;t<=1600;t+=25){
    const a=manualDoorFrame('home',1000+t,host),b=manualDoorFrame('home',3000+t,guest);
    assert.deepEqual(a,b);
    const feet=manualDoorStanceFrame(host,a.t,a);
    assert.equal(blocked(feet.x,feet.z),false);
    assert.ok(feet.z<0);
    if(t<DOOR_APPROACH_MS){assert.ok(a.preparing);assert.equal(a.hand,0);assert.equal(a.progress,1);}
    if(a.progress<1)assert.ok(a.hand>.98||a.t>.78);
  }
  assert.equal(planHingedDoorApproach({start,center,normal,side:-1,handle,blocked:()=>true,finish}),null);
  assert.equal(readManualDoorMoves({home:{...row,approach:{...approach,x1:80}}},null,3325).home.approach,undefined);
});

test('reach travels clear of the ribcage from either side and pins a forward handle',()=>{
  const actor=new THREE.Group();
  actor.position.set(14,.2,27);actor.rotation.y=1.84;actor.scale.setScalar(.91);
  actor.updateMatrixWorld(true);
  const world=(x,y,z)=>actor.localToWorld(new THREE.Vector3(x,y,z));
  for(const side of [-1,1]){
    const shoulder=world(.19*side,1.38,0),rest=world(.195*side,.96,.02),goal=world(.11*side,1.05,.48);
    for(let i=0;i<100;i++){
      const p=hingedDoorArmRoute(THREE,actor,shoulder,rest,goal,i/100),local=actor.worldToLocal(p.position);
      assert.equal(p.side,side);assert.equal(p.pole.x,side);
      if(local.z<.16)assert(local.x*side>=.225-1e-8);
    }
    const locked=hingedDoorArmRoute(THREE,actor,shoulder,rest,goal,1);
    assert.equal(locked.touching,true);
    assert(locked.position.distanceTo(goal)<1e-8);
    const behind=hingedDoorArmRoute(THREE,actor,shoulder,rest,world(0,1.20,-.12),1);
    assert.equal(behind.touching,false);
    assert(actor.worldToLocal(behind.position).x*side>=.225-1e-8);
  }
});

test('dedicated door start and later host refinements share actor and phase with each observer',()=>{
  const event={id:17,actor:'guest-one',side:-1,open:true,elapsed:0,stance:{x:0,z:-.61,yaw:3,facing:3}};
  const firsts=[1000,8300].map(now=>readManualDoorMoves({staff:event},null,now));
  for(const i of [0,1]){
    const now=i?8300:1000;
    const patch=readManualDoorMoves({staff:{...event,elapsed:90}},firsts[i],now+100);
    assert.equal(patch.staff.actor,'guest-one');
    assert.equal(patch.staff.at,now); // delayed world snapshots cannot rewind
    const frame=manualDoorFrame('staff',now+440,patch.staff);
    assert(frame.hand>.98&&frame.progress>0);
  }
});

test('first-person eye inherits the real rig motion once, independent of the collision stance',()=>{
  const T=THREE,avatar=new T.Group(),head=new T.Bone(),pivot=new T.Group(),camera=new T.PerspectiveCamera();
  avatar.position.set(10,0,-7);avatar.rotation.y=1.25;avatar.add(head);
  head.position.set(0,1.55,0);
  pivot.position.set(10,1.66,-7);pivot.rotation.set(.18,1.25,.02);pivot.add(camera);camera.rotation.x=-.34;
  const point=n=>n.getWorldPosition(new T.Vector3()),rotation=n=>n.getWorldQuaternion(new T.Quaternion());
  const eye=createDoorEyeFollower(T);
  const beforeHead=point(head),beforeEye=point(camera),beforeView=rotation(camera);
  eye.capture(head);
  head.position.set(.04,1.36,.37);head.rotation.x=.52;
  assert.equal(eye.apply(camera),true);
  const delta=point(head).sub(beforeHead);
  assert.ok(point(camera).sub(beforeEye).distanceTo(delta)<1e-8);
  assert.ok(Math.abs(rotation(camera).angleTo(beforeView)-.28)<1e-7,'large spine bend must not whip the view');
  assert.equal(eye.apply(camera),false);
  assert.ok(point(camera).sub(beforeEye).distanceTo(delta)<1e-8,'do not accumulate the pose on duplicate draw');
  camera.position.set(0,0,0);camera.rotation.set(-.34,0,0);
  eye.capture(head);eye.apply(camera);
  assert.ok(point(camera).distanceTo(beforeEye)<1e-8,'a neutral animation frame leaves ordinary camera aim in charge');
});

test('eye stays on its side of the actual door panel and can follow around the tip',()=>{
  const T=THREE,eye=createDoorEyeFollower(T),head=new T.Bone(),camera=new T.PerspectiveCamera();
  const leaf={hinge:new T.Vector3(0,0,0),tip:new T.Vector3(1,0,0)};
  for(const side of [-1,1])for(const x of [.5,1.5]){
    camera.position.set(x,1.66,side*.23);head.position.set(x,1.55,side*.23);
    eye.capture(head);
    head.position.y-=.13;head.position.z-=side*.47;
    eye.apply(camera,leaf);
    assert.ok(Math.abs(camera.position.y-1.53)<1e-8,'preventing wall clips should still follow lowered head');
    if(x<1)assert.ok(Math.abs(camera.position.z-side*.095)<1e-8);
    else assert.ok(Math.abs(camera.position.z+side*.24)<1e-8,'outside the moving leaf, follow the full lean');
  }
});

test('an opening and closing passage swap their push/pull action on each side',()=>{
  for(const yaw of [0,.82,2.7])for(const angle of [-1.55,1.55]){
    const {at}=sampleDoor(angle,undefined,yaw);
    for(const side of [-1,1]){
      const opensWithPush=angle*side>0;
      assert.equal(hingedDoorPushesAway(at,side,true),opensWithPush);
      assert.equal(hingedDoorPushesAway(at,side,false),!opensWithPush);
    }
  }
});

test('the host and guests share push/pull mode; pushing keeps the hand on its timeline but removes the bend',()=>{
  const row={id:2,actor:'peer',open:false,side:1,elapsed:515,
    stance:{x:.5,z:0,yaw:0,facing:0},approach:{x0:0,z0:0,x1:.5,z1:0},lean:.72};
  const now=1340;
  const push=readManualDoorMoves({home:{...row,push:true}},null,now).home;
  const pull=readManualDoorMoves({home:{...row,push:false}},null,now).home;
  const f=manualDoorFrame('home',now+185,push),g=manualDoorFrame('home',now+185,pull);
  assert.equal(f.push,true);assert.equal(f.lean,0);assert.equal(f.hand,g.hand);assert.equal(f.progress,g.progress);
  assert.equal(g.push,false);assert.ok(g.lean>.5);
  assert.equal(readManualDoorMoves({home:{...row,push:false}}, {home:push},now+10).home.push,true);
});

test('upright push holds the nearby grip, follows the leaf and releases past full reach',()=>{
  const v=(...args)=>new THREE.Vector3(...args);
  const grip={center:v(.82,1.1,.055),outward:v(0,0,1),hinge:v(0,0,0),tip:v(1,0,0)};
  const near=v(.8,1.22,.4);
  const held=hingedDoorPushWrist(THREE,grip,near,.45);
  const latch=hingedDoorWrist(THREE,{...grip,approach:near,depth:.089,palmDrop:.024});
  assert.equal(held.hold,1);assert.ok(held.goal.wrist.distanceTo(latch.wrist)<1e-8);
  const shoulder=v(.19,1.2,.33),reachable=hingedDoorPushWrist(THREE,grip,shoulder,.45);
  assert.ok(reachable.goal.wrist.x<.35);assert.equal(reachable.hold,1);
  const distant=hingedDoorPushWrist(THREE,grip,v(.19,1.2,2.2),.45);
  assert.equal(distant.hold,0);
});

test('pull stance puts the latch at the right shoulder and sends the same turn to observers',()=>{
  for(const yaw of [-2.4,-.8,0,1.2,2.9]){
    const pos={x:12,z:7},x=-Math.sin(yaw),z=-Math.cos(yaw);
    const handle={x:pos.x+x*.62,z:pos.z+z*.62};
    const pull=makeManualDoorStance(pos,yaw,handle,null,true);
    const push=makeManualDoorStance(pos,yaw,handle,null,false);
    const projection=stance=>(handle.x-pos.x)*Math.cos(stance.facing)-(handle.z-pos.z)*Math.sin(stance.facing);
    assert.ok(projection(pull)>.17&&projection(pull)<.20);
    assert.ok(Math.abs(projection(push))<1e-8);
    const host={actor:'p1',id:5,side:1,open:false,at:0,elapsed:450,stance:pull,push:false};
    const remote=readManualDoorMoves({home:host},null,1450).home;
    assert.deepEqual(manualDoorStanceFrame(remote,.45),manualDoorStanceFrame(host,.45));
  }
});

test('local and observer use one door grip solver; the pull has no free-left-arm reach',async()=>{
  const {readFile}=await import('node:fs/promises');
  const html=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  const start=html.indexOf('function poseHingedDoorActor(');
  const body=html.slice(start,html.indexOf('function updateManualDoors(',start));
  assert.match(html,/poseHingedDoorActor\(actor,bones,grip,frame\)/);
  assert.match(html,/poseHingedDoorActor\(remote\.avatar,bones,grip,active\.frame\)/);
  assert.match(body,/rightarm:arm,rightforearm:fore,righthand:hand/);
  assert.match(body,/if\(frame\.push&&left&&leftFore&&leftHand\)/);
  assert.match(html,/makeManualDoorStance\(from,facing,hinged\?handle:null,retreat,hinged&&!push\)/);
});
