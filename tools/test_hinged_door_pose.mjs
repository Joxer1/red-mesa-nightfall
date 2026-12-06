import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createHingedDoorLevers,hingedDoorCoordinates,hingedDoorReach,hingedDoorWrist,doorRetreatFit} from '../son-cikis/hinged-door-pose.mjs';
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

test('both real handles are pressed down before the hinge starts and stay aligned during the swing',()=>{
  const {hinge,spec}=sampleDoor(-1.64,undefined,1.09);
  const levers=createHingedDoorLevers(THREE,hinge,spec.grab);
  const move={open:true,at:0};
  const down=manualDoorFrame('home',231,move);
  assert.equal(down.lever,1);
  assert.equal(down.progress,0);
  const released=hingedDoorCoordinates(THREE,hinge,spec,1,0);
  assert.ok(hingedDoorCoordinates(THREE,hinge,spec,1,0,1).center.y<released.center.y-.03);
  for(const now of [176,231,380,510,730,920,1050]){
    const frame=manualDoorFrame('home',now,move);
    levers.setPress(frame.lever);
    hinge.rotation.y=spec.angle*frame.progress;
    for(const [index,side] of [-1,1].entries()){
      const grip=hingedDoorCoordinates(THREE,hinge,spec,side,frame.progress,frame.lever);
      const lever=hinge.children.filter(o=>o.isGroup)[index];
      const physicalCenter=lever.children[1].getWorldPosition(new THREE.Vector3());
      assert.ok(grip.center.distanceTo(physicalCenter)<1e-8);
      assert.ok(grip.palmPoint.distanceTo(physicalCenter)<.020);
    }
  }
});
