import {existsSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRedCar,redCarCollides,redCarImpactRollover} from '../son-cikis/player-car.mjs';
import {createRedCarRecovery,planRedCarTow,TOW_TRUCK_URL,validatedTowVisual} from '../son-cikis/red-car-recovery.mjs';

const bay={x:22,z:6,yaw:Math.PI/2},pump={x:22,z:-15,yaw:Math.PI/2};
const bounds={minX:-110,maxX:110,minZ:-100,maxZ:100};
const origin={x:-30,z:-9,yaw:Math.PI/2};
const barriers=[{x:-6,z:-7,halfX:3,halfZ:2.4}];
const paths={fuel:[pump],parking:[bay]};
function simulation(reason){
  const host=createRedCar(bay),guest=createRedCar(bay);
  host.activate();host.enter('pilot',bay);host.enter('passenger',bay);
  host.sync({...host.snapshot(),...origin,fuel:reason==='fuel'?0:12,durability:reason==='rollover'?0:42,roll:reason==='rollover'?Math.PI:0});
  const notices=[],pops=[];
  const rescue=createRedCarRecovery({redCar:host,bounds:()=>bounds,blocks:()=>barriers,targets:()=>paths,
    evacuate(){
      for(const id of host.occupants().filter(Boolean)){
        const out=host.leave(id,()=>true);
        assert.ok(out.position);pops.push(id);
      }
    },announce:s=>notices.push(s)});
  return {host,guest,notices,pops,rescue};
}
test('rollover is only obtained by crossing the zero-durability threshold',()=>{
  assert.equal(redCarImpactRollover(5,55,.99,17),0);
  assert.equal(redCarImpactRollover(0,0,.99,17),0);
  assert.equal(redCarImpactRollover(0,12,0,17),Math.PI);
  assert.equal(redCarImpactRollover(0,13,-.7,17),-Math.PI);
});
test('recovery routes around an obstruction and rejects occupied or blocked destinations',()=>{
  const plan=planRedCarTow('fuel',origin,paths,bounds,barriers,null);
  assert.ok(plan);
  assert.ok(plan.carry.points.length>2);
  assert.ok(plan.arrive.total>=4&&plan.depart.total>=4);
  assert.equal(planRedCarTow('fuel',origin,paths,bounds,barriers,null,[pump]),null);
  assert.equal(planRedCarTow('fuel',origin,paths,bounds,[...barriers,{...pump,halfX:4,halfZ:4}],null),null);
});
for(const reason of ['fuel','rollover'])test(reason+' tow pursues the correct safe target and exact state sync',()=>{
  const {host,guest,notices,pops,rescue}=simulation(reason);
  let maxRoll=0,minRoll=Infinity,states=new Set(),carryingChecks=0;
  for(let i=0;i<900;i++){
    const now=i*100,held=rescue.tick(.1,now);
    if(!held)host.step(.1,now,bounds,barriers);
    guest.sync(JSON.parse(JSON.stringify(host.snapshot())));
    if(host.pose.tow){
      states.add(host.pose.tow.stage);
      assert.deepEqual(guest.pose.tow,host.pose.tow);
      const shown=guest.render(.1,true);
      assert.ok(Number.isFinite(shown.roll)&&Number.isFinite(shown.lift));
      if(host.pose.tow.stage==='carry'){
        carryingChecks++;
        assert.equal(redCarCollides(host.pose,bounds,barriers),false);
        if(carryingChecks>3)assert.equal(host.enter('random',host.pose),'tow',JSON.stringify({i,p:host.pose}));
      }
      if(host.pose.tow.stage==='hook'){
        maxRoll=Math.max(maxRoll,host.pose.roll);minRoll=Math.min(minRoll,host.pose.roll);
      }
    }
    if(held)assert.ok(!host.occupants().some(Boolean));
  }
  assert.deepEqual(pops,['pilot','passenger']);
  assert.deepEqual([...states],['arrive','hook','carry','release','depart']);
  assert.ok(carryingChecks>=20);
  if(reason==='rollover')assert.ok(maxRoll>3&&minRoll<.1);
  assert.equal(host.pose.tow,null);
  assert.equal(host.pose.roll,0);
  assert.equal(host.pose.recoveryBusy,false);
  const target=reason==='fuel'?pump:bay;
  assert.ok(Math.hypot(host.pose.x-target.x,host.pose.z-target.z)<1e-6);
  assert.equal(host.fuel,reason==='fuel'?0:12);
  assert.equal(host.durability,reason==='rollover'?100:42,'fuel recovery does not repair damage');
  assert.equal(notices.length,2);
  if(reason==='fuel'){
    assert.ok(host.pose.recoveryHold);
    const at={id:'free-pump',x:pump.x,z:pump.z-2.65};
    assert.equal(host.startFuel('pilot',at,[at]),'ok');
    for(let i=0;i<50;i++)host.step(.1,90000+i*100,bounds,barriers);
    assert.ok(host.fuel>30&&!host.pose.recoveryHold);
  }
});
test('tow packet validates malformed room state and package uses decoder-free articulated CC0 model',()=>{
  const vehicle={id:1,reason:'fuel',stage:'carry',loading:1,x:6,z:9,yaw:1.2};
  assert.deepEqual(validatedTowVisual(vehicle),vehicle);
  for(const packet of [null,{...vehicle,reason:'other'},{...vehicle,x:NaN},{...vehicle,yaw:1e7}])
    assert.equal(validatedTowVisual(packet),null);
  assert.ok(existsSync(new URL(TOW_TRUCK_URL)));
  const b=readFileSync(new URL(TOW_TRUCK_URL)),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  assert.equal(b.subarray(0,4).toString(),'glTF');
  assert.ok(b.length<180000);
  assert.ok(!j.extensionsRequired.includes('EXT_meshopt_compression'));
  assert.ok(!j.extensionsRequired.includes('KHR_texture_basisu'));
  for(const part of ['underlift','underlift_extension','boom','hook','wheel_FL','wheel_FR','wheel_RL','wheel_RR'])
    assert.ok(j.nodes.some(n=>n.name===part));
});
