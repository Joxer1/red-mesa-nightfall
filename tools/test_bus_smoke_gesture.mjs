import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {busSmokeBeat,busSmokeHandTarget,busSmokeFingerRings,BUS_CIGARETTE} from '../son-cikis/bus-smoke-gesture.mjs';
import {busServicePace,busExcessDelay,BUS_LATE_AT} from '../son-cikis/bus-stop-life.mjs';

test('right-hand prop is between the two distinct finger pads, not in the forearm direction',()=>{
  const [x,,z]=BUS_CIGARETTE.pinch;
  const inner=(i,sign)=>{
    const bands=busSmokeFingerRings(i);
    const [a,b]=bands.slice(2,4),t=(z-a[2])/(b[2]-a[2]);
    return a[0]+(b[0]-a[0])*t+sign*(a[3]+(b[3]-a[3])*t);
  };
  assert.ok(x>inner(0,1)&&x<inner(1,-1));
  for(const edge of [inner(0,1),inner(1,-1)])
    assert.ok(Math.abs(edge-x)*BUS_CIGARETTE.scale<BUS_CIGARETTE.radius,'pad reaches paper');
  assert.ok(busSmokeFingerRings(2).at(-1)[2]>-.10,'ring finger curled clear');
  assert.ok(busSmokeFingerRings(3).at(-1)[2]>-.09,'little finger curled clear');
});
test('filter and ember stay at opposite ends, with the filter reaching lip while props reorient smoothly',()=>{
  const q=new T.Quaternion(),head=new T.Vector3(8,1.39,-14),shoulder=head.clone().add(new T.Vector3(-.19,-.18,0));
  const targets=[];
  for(let i=0;i<240;i++){
    const t=.86+i*.0084,beat=busSmokeBeat(t),f=busSmokeHandTarget(T,shoulder,head,q,0,beat);
    if(i)assert.ok(f.orientation.angleTo(targets.at(-1))<.11);
    targets.push(f.orientation);
    if(beat.puff<1)continue;
    const pinch=f.wrist.clone().add(new T.Vector3(...BUS_CIGARETTE.pinch).multiplyScalar(BUS_CIGARETTE.scale).applyQuaternion(f.orientation));
    const filter=pinch.clone().addScaledVector(f.axis,-BUS_CIGARETTE.filter);
    const ember=pinch.clone().addScaledVector(f.axis,BUS_CIGARETTE.tip);
    assert.ok(filter.distanceTo(f.mouth)<1e-8);
    assert.ok(ember.z-filter.z>.065);
  }
  assert.equal(busSmokeBeat(1.33).ignition,1);assert.equal(busSmokeBeat(3.72).ignition,0);
  assert.ok(busSmokeBeat(3.72).puff>.98);
});
test('ordinary first station service can be late without a red light, but regular trips stay on time',()=>{
  function simulate(trip,from){
    const s={trip,from,phase:'approach',service:true,elapsed:0};let missing=0,frames=0,starts=0;
    while(s.elapsed<4.8&&frames++<600){
      const dt=.05,pace=busServicePace(s),travel=dt*pace;
      assert.ok(travel>0); // traffic keeps rolling
      const d=busExcessDelay(missing,dt,travel,pace<.999);
      if(missing<BUS_LATE_AT&&d>=BUS_LATE_AT)starts++;
      missing=d;s.elapsed+=travel;
    }
    return {missing,starts};
  }
  const late=simulate(1,'station');assert.ok(late.missing>4.2&&late.missing<6.2);assert.equal(late.starts,1);
  assert.equal(simulate(2,'station').starts,0);assert.equal(simulate(1,'home').starts,0);
  assert.equal(simulate(2,'home').starts,1);
});
