import {test} from 'node:test';
import assert from 'node:assert/strict';
import {manualDoorFrame,manualDoorRetreat,manualDoorRetreatFrame,manualDoorSweepClear,readManualDoorMoves,MANUAL_DOOR_MS,makeManualDoorStance,manualDoorStanceFrame,manualDoorFootFrame,manualDoorGripStrength} from '../son-cikis/rig-contact.mjs';

test('house pull steps backwards on the original interior side before collision closes',()=>{
  const plan=manualDoorRetreat({x:.10,z:-.24},{x:0,z:0},{x:0,z:1},-1);
  assert.ok(plan);
  assert.equal(manualDoorRetreatFrame(plan,0).z,-.24);
  assert.equal(manualDoorRetreatFrame(plan,.17).moving,false);
  const motion={at:0,open:false};
  for(let i=0;i<=100;i++){
    const t=i/100,frame=manualDoorFrame('home',t*MANUAL_DOOR_MS.home,motion);
    const step=manualDoorRetreatFrame(plan,t);
    assert.ok(step.z<0);
    if(frame.progress<.57)assert.ok(step.z<-.43);
  }
  assert.equal(manualDoorRetreatFrame(plan,.35).moving,true);
  assert.equal(manualDoorRetreatFrame(plan,.90).moving,false);
  assert.ok(plan.z1<=-.55);
});

test('rotated staff doorway stays on the requested side; existing wall obstacles are never tunneled',()=>{
  const plane={x:10,z:20},normal={x:1,z:0};
  const across=manualDoorRetreat({x:10.12,z:20.20},plane,normal,1);
  assert.ok(across?.x1>10.60);
  assert.equal(across.z1,20.20);
  assert.equal(manualDoorRetreat({x:10.12,z:20.20},plane,normal,-1),null);
  assert.equal(manualDoorRetreat({x:10.12,z:20.20},plane,normal,1,x=>x>10.32),null);
  assert.equal(manualDoorRetreat({x:10.12,z:20.20},plane,normal,1,x=>x>10.34&&x<10.50),null);
  assert.ok(manualDoorRetreat({x:10.12,z:20.20},plane,normal,1,x=>x<10.20));
});

test('host snapshots preserve one bounded closing trajectory for all players',()=>{
  const retreat={x0:10,z0:10,x1:10.34,z1:10};
  const row={id:13,actor:'guest',open:false,side:1,elapsed:100,retreat};
  const first=readManualDoorMoves({staff:row},null,200);
  const repeated=readManualDoorMoves({staff:{...row,elapsed:250,retreat:{...retreat,x1:10.6}}},first,350);
  assert.deepEqual(repeated,first);
  assert.deepEqual(first.staff.retreat,retreat);
  assert.deepEqual(readManualDoorMoves({staff:{...row,open:true}},null,350).staff.retreat,retreat);
  assert.deepEqual(readManualDoorMoves({home:{...row,open:true}},null,350).home.retreat,retreat);
  assert.equal(readManualDoorMoves({garage:row},null,350).garage.retreat,undefined);
  assert.equal(readManualDoorMoves({staff:{...row,retreat:{...retreat,x1:15}}},null,350).staff.retreat,undefined);
  assert.equal(readManualDoorMoves({staff:{...row,retreat:{...retreat,x1:NaN}}},null,350).staff.retreat,undefined);
});

test('staff door steps around a jamb while staying inside its original room',()=>{
  const start={x:.33,z:-.29},center={x:0,z:0},normal={x:0,z:1};
  const wall=(x,z)=>x>.275&&z<-.36&&z>-.73;
  assert.equal(manualDoorRetreat(start,center,normal,-1,wall),null);
  const plan=manualDoorRetreat(start,center,normal,-1,wall,{diagonal:true});
  assert.ok(plan&&plan.x1<plan.x0&&plan.z1<-.54);
  for(let i=0;i<=50;i++){
    const p=manualDoorRetreatFrame(plan,i/50);
    assert.ok(p.z<0);assert.equal(wall(p.x,p.z),false);
  }
});

test('staff leaf free edge retreat clears actual swing and can replicate a longer diagonal',async()=>{
  const {manualDoorSweepClear}=await import('../son-cikis/rig-contact.mjs');
  const hinge={x:-.46,z:-.04};
  const leafAt=p=>({hinge,tip:{x:hinge.x+.9*Math.cos(p*1.658),z:hinge.z-.9*Math.sin(p*1.658)}});
  const unsafe={x0:-.10,z0:-.62,x1:-.10,z1:-.62};
  assert.equal(manualDoorSweepClear(unsafe,leafAt),false);
  const edge={x:-.48,z:-1.08};
  const safe=manualDoorRetreat(edge,{x:0,z:0},{x:0,z:1},-1,()=>false,{diagonal:true,leafAt});
  assert.ok(safe&&safe.z1<edge.z&&manualDoorSweepClear(safe,leafAt));
  const move={id:3,actor:'guest',open:false,side:-1,elapsed:525,retreat:{x0:-.5,z0:-.2,x1:.03,z1:-.82}};
  assert.deepEqual(readManualDoorMoves({staff:move},null,900).staff.retreat,move.retreat);
});

test('swing-in personnel door detects a standing visitor for either travel direction',()=>{
  const leafAt=t=>{
    const theta=t*Math.PI*.5;
    return {hinge:{x:0,z:0},tip:{x:Math.cos(theta),z:Math.sin(theta)}};
  };
  const fixed=(x,z)=>({x0:x,x1:x,z0:z,z1:z});
  assert.equal(manualDoorSweepClear(fixed(.6,.6),leafAt,.29,true),false);
  assert.equal(manualDoorSweepClear(fixed(.6,.6),leafAt,.29,false),false);
  assert.equal(manualDoorSweepClear(fixed(.6,-.6),leafAt,.29,true),true);
  assert.equal(manualDoorSweepClear(fixed(.6,-.6),leafAt,.29,false),true);
});

test('door actor and observer use the same stance, heading and still/step phase',()=>{
  const position={x:0,z:-.24}, retreat={x0:0,z0:-.24,x1:.43,z1:-.65};
  const stance=makeManualDoorStance(position,2.5,{x:.2,z:.02},retreat);
  const row={id:1,actor:'guest',open:false,side:-1,elapsed:110,retreat,stance};
  const host={...row,at:1000};
  const guest=readManualDoorMoves({staff:row},null,2110).staff;
  for(const t of [0,.17,.35,.65,.78,1]){
    const h=manualDoorFrame('staff',1000+t*1050,host);
    const g=manualDoorFrame('staff',2000+t*1050,guest);
    const a=manualDoorStanceFrame(host,h.t),b=manualDoorStanceFrame(guest,g.t);
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<1e-12&&Math.abs(a.yaw-b.yaw)<1e-12);
    if(t>.2)assert.ok(-Math.sin(a.yaw)*.43+Math.cos(a.yaw)*.41<0,'retreat stays behind actor');
  }
  const still=makeManualDoorStance(position,2.5,{x:8,z:8},null);
  assert.deepEqual(manualDoorStanceFrame({stance:still},.65),{...position,moving:false,yaw:2.5});
  assert.equal(readManualDoorMoves({staff:{...row,stance:{...stance,x:5}}},null,300).staff.stance,undefined);
});
test('short and long backward moves lift each foot separately and both finish planted',()=>{
  for(const distance of [.19,.34,.60,.95]){
    const path={x0:0,z0:0,x1:0,z1:distance};
    let seenLeft=false,seenRight=false;
    for(let i=0;i<=100;i++){
      const t=i/100,L=manualDoorFootFrame(path,t,true),R=manualDoorFootFrame(path,t,false);
      seenLeft||=L.lift>.02&&R.lift===0;
      seenRight||=R.lift>.02&&L.lift===0;
      assert.ok(L.progress>=0&&L.progress<=1&&R.progress>=0&&R.progress<=1);
    }
    assert.ok(seenLeft&&seenRight);
    assert.deepEqual(manualDoorFootFrame(path,.1,true),{progress:0,lift:0});
    for(const left of [true,false])assert.deepEqual(manualDoorFootFrame(path,.78,left),{progress:1,lift:0});
  }
});

test('the character releases a wide-swing handle instead of chasing it with a sliding body',()=>{
  assert.equal(manualDoorGripStrength(1,.49,.52),1);
  assert.ok(manualDoorGripStrength(1,.63,.52)>.15);
  assert.equal(manualDoorGripStrength(1,.89,.52),0);
  assert.equal(manualDoorGripStrength(.5,.49,.52),.5);
});
