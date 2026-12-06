import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  entranceCoordinates,nighttimeDoorWitness,marketDoorManualAllowed,makeBusinessEgress,
  stepBusinessEgress,placardAim,placardAngle,finishPlacardFlip
} from '../son-cikis/business-entrance.mjs';
const door={x:3,z:-2,yaw:0.73};
const pos=(x,z)=>({x:door.x+x*Math.cos(door.yaw)+z*Math.sin(door.yaw),z:door.z-x*Math.sin(door.yaw)+z*Math.cos(door.yaw)});
test('closed-market safety recognises the inside of a rotated entrance independently of guest position',()=>{
  const indoor=entranceCoordinates(door,pos(.3,-1.1));
  assert.ok(Math.abs(indoor.side-.3)<1e-12);assert.ok(Math.abs(indoor.depth+1.1)<1e-12);
  assert.equal(nighttimeDoorWitness(door,pos(.1,-1.1)),true);
  assert.equal(nighttimeDoorWitness(door,pos(.1,1.1)),false);
  assert.equal(nighttimeDoorWitness(door,pos(1.9,-.8)),false);
  assert.equal(marketDoorManualAllowed(door,pos(.1,-1.0),true),true);
  assert.equal(marketDoorManualAllowed(door,pos(.1,1.0),true),false);
  assert.equal(marketDoorManualAllowed(door,pos(.1,1.0),false),true);
  assert.equal(marketDoorManualAllowed(door,pos(.1,3.0),false),false);
});
test('closed doors hold for players already crossing and queues genuinely leave',()=>{
  const e=makeBusinessEgress(),frame={door,closed:true,progress:0};
  assert.equal(stepBusinessEgress(e,{...frame,positions:[pos(.14,.42)],now:2100}),false);
  assert.equal(stepBusinessEgress(e,{...frame,positions:[pos(.14,-.75)],now:2120}),true);
  assert.equal(stepBusinessEgress(e,{...frame,progress:.83,positions:[pos(.14,.12)],now:2440}),true);
  assert.equal(stepBusinessEgress(e,{...frame,progress:.83,positions:[pos(.14,.74)],now:2700}),true);
  assert.equal(stepBusinessEgress(e,{...frame,progress:.83,positions:[pos(.14,.74)],now:3240}),false);
  assert.equal(stepBusinessEgress(e,{...frame,escorts:[pos(.20,1.08)],now:3290}),true);
  assert.equal(stepBusinessEgress(e,{...frame,closed:false,now:3330}),null);
  assert.equal(e.holdUntil,0);
});
test('normal E towards the door cannot accidentally select the adjacent hours sign',()=>{
  const feet={x:-.65,z:1.28};
  const eye={x:feet.x,y:1.64,z:feet.z};
  const sign={x:-1.62,y:1.56,z:.14};
  const direction=(x,y,z)=>{const d=Math.hypot(x,y,z);return{x:x/d,y:y/d,z:z/d};};
  assert.equal(placardAim(feet,eye,direction(.65,0,-1.28),sign),false);
  assert.equal(placardAim(feet,eye,direction(.65,0,-1.28),sign,true),false);
  assert.equal(placardAim(feet,eye,direction(-.97,-.08,-1.14),sign),true);
  assert.equal(placardAim({...feet,z:4},eye,direction(-.97,-.08,-1.14),sign),false);
});
test('opening and closure markers traverse a smooth arc without overshoot',()=>{
  const values=[0];
  for(let i=0;i<75;i++)values.push(finishPlacardFlip(values.at(-1),1,1/60));
  assert.equal(values.at(-1),1);
  assert.ok(placardAngle(values[1])<.036);
  assert.equal(placardAngle(1),Math.PI);
  const halfway=values.find(v=>v>.44&&v<.54);
  assert.ok(halfway);
  let reverse=1;
  for(let i=0;i<75;i++)reverse=finishPlacardFlip(reverse,0,1/30);
  assert.equal(reverse,0);
  assert.equal(placardAngle(reverse),0);
});
test('a real shared door controls both leaves; no placeholder ground post survives',()=>{
  const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  const hardware=readFileSync(new URL('../son-cikis/business-entrance.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(html,/BoxGeometry\(\.12,1\.18,\.14\)|makeNameSprite\('MARKET KAPALI'\)/);
  assert.match(html,/toggleShopDoor\(remote.target,false\)/);
  assert.match(html,/businessClosed=world.businessClosed===true;updateBusinessSign\(\)/);
  assert.match(html,/storeDoor.progress>=MARKET_OPEN_PASSABLE.*collisionBoxes.splice/);
  assert.match(hardware,/hinge\.rotation\.x=angle/);
  assert.doesNotMatch(hardware,/new THREE\.(PointLight|SpotLight|Sprite)/);
});
