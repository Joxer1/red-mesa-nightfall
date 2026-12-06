import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRedCarLook,redCarCockpitEye,redCarSeatPosition,redCarViewDirection,RED_CAR_CABIN_SEATS
} from '../son-cikis/player-car.mjs';
import {isCabinBeltCap,isCabinBodyCap,isCabinFrontWindowFiller} from '../son-cikis/assets/station-scenery/player-car-cabin.mjs';

test('mouse and touch deltas raise and lower the eye direction, not the car',()=>{
  for(const sensitivity of [.0023,.005]){
    for(const carYaw of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
      const look=createRedCarLook();
      const level=redCarViewDirection(carYaw,look.step(1));
      look.move(0,-48,sensitivity);
      const up=redCarViewDirection(carYaw,look.step(1));
      look.move(0,96,sensitivity);
      const down=redCarViewDirection(carYaw,look.step(1));
      assert.ok(up.y>level.y&&down.y<level.y);
      look.reset();look.move(36,0,sensitivity);
      const right=redCarViewDirection(carYaw,look.step(1));
      assert.ok(right.x*(-Math.cos(carYaw))+right.z*Math.sin(carYaw)>.05);
      assert.ok(Math.abs(Math.hypot(right.x,right.y,right.z)-1)<1e-6);
    }
  }
});
test('eyes, seats and hips share four physically distinct chassis anchors',()=>{
  const pose={x:20,z:5,yaw:Math.PI/2};
  for(const [i,anchor] of RED_CAR_CABIN_SEATS.entries()){
    const seat=redCarSeatPosition(pose,i),eye=redCarCockpitEye(pose,i);
    assert.ok(Math.abs(seat.x-(20+anchor.z))<1e-9&&Math.abs(seat.z-(5-anchor.x))<1e-9);
    assert.ok(Math.abs(eye.x-seat.x-.084)<1e-9&&Math.abs(eye.z-seat.z)<1e-9);
    assert.equal(eye.y,anchor.eyeY);
    assert.ok(anchor.eyeY-anchor.cushionY>.49&&anchor.eyeY+.10<1.39);
  }
  assert.ok(RED_CAR_CABIN_SEATS[0].z-RED_CAR_CABIN_SEATS[2].z>.73);
});
test('only the authored decorative belt-height cap is removed, not glass or window trim',()=>{
  const lid=[[-.86,.96,-1.45],[.86,.96,-1.45],[.86,.96,-.08]].map(([x,y,z])=>({x,y,z,swatch:4}));
  assert.equal(isCabinBeltCap(lid),true);
  for(const patch of [{y:1.07},{swatch:10},{swatch:2},{x:.88},{z:1.2}]){
    assert.equal(isCabinBeltCap(lid.map((v,i)=>i===0?{...v,...patch}:v)),false);
  }
});

test('open up painted chassis caps and internal seam without cutting bodywork',()=>{
  const face=(...p)=>p.map(([x,y,z])=>({x,y,z,swatch:3}));
  assert.ok(isCabinBodyCap(face([-.82,.968,-.095],[-.82,.968,.9],[.82,.968,.9])));
  assert.ok(isCabinBodyCap(face([.878,.97,-.093],[-.882,.97,-1.453],[-.882,.97,-.093])));
  assert.ok(isCabinBodyCap(face([.83,.29,-.095],[-.82,.968,-.095],[.82,.968,-.095])));
  assert.ok(isCabinBodyCap(face([-.91,.768,-.96],[-.91,.768,-.095],[.91,.768,-.095])));
  assert.ok(isCabinBodyCap(face([.914,.77,-.95],[.914,.77,-1.0009],[-.906,.77,-1.0009]).map(v=>({...v,swatch:4}))));
  assert.equal(isCabinBodyCap(face([.83,.29,-.095],[.82,.968,-.095],[.82,.968,.9])),false);
  assert.equal(isCabinBodyCap(face([-.82,.968,.93],[-.82,.968,2.2],[.82,.968,2.2])),false);
});

test('window opening only removes the painted front-door filler, mirrored',()=>{
  const f=(...rows)=>rows.map(([x,y,z])=>({x,y,z,swatch:4}));
  const pane=f([.86,.96,.92],[.86,.96,-.08],[.74,1.39,-.08]);
  assert.ok(isCabinFrontWindowFiller(pane));
  assert.ok(isCabinFrontWindowFiller(pane.map(v=>({...v,x:-v.x}))));
  assert.ok(!isCabinFrontWindowFiller(pane.map((v,i)=>i===0?{...v,swatch:10}:v)));
  assert.ok(!isCabinFrontWindowFiller(pane.map((v,i)=>i===0?{...v,z:-1.45}:v)));
  assert.ok(!isCabinFrontWindowFiller(pane.map((v,i)=>i===0?{...v,x:-v.x}:v)));
});
