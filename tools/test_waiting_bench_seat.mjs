import test from 'node:test';
import assert from 'node:assert/strict';
import {WAIT_BENCH_FRONT,WAIT_BENCH_TOP,WAIT_BENCH_PELVIS_Z,WAIT_BENCH_THIGH_HEIGHT,waitingBenchLegTargets}
  from '../son-cikis/assets/station-home/waiting-bench-seat.mjs';
import {busWaitPose} from '../son-cikis/bus-stop-life.mjs';

test('outdoor bench has dedicated hip and forward shins in both shelter orientations',()=>{
  for(const direction of [-1,1]){
    const face=-direction;
    const w=busWaitPose({shelter:{x:1,z:2},direction,dock:{name:'origin',at:{x:1,z:2+face*4}},index:1});
    assert.equal(w.benchSeat,true);assert.equal(w.sit,1);
    assert.ok(Math.abs((w.cushion.z-2)*face-WAIT_BENCH_PELVIS_Z)<1e-8);
    assert.equal(w.cushion.y,WAIT_BENCH_TOP);
    const hip={x:w.x,y:w.cushion.y+WAIT_BENCH_THIGH_HEIGHT,z:w.z};
    const {knee,ankle}=waitingBenchLegTargets(hip,{x:0,z:face},.251,.322,0);
    assert.ok((knee.z-2)*face>WAIT_BENCH_FRONT+.12);
    assert.ok((ankle.z-2)*face>WAIT_BENCH_FRONT+.15);
    assert.ok(knee.y>WAIT_BENCH_TOP+.055);
    assert.ok(Math.abs(Math.hypot(knee.y-hip.y,knee.z-hip.z)-.251)<1e-8);
    assert.ok(Math.abs(Math.hypot(ankle.y-knee.y,ankle.z-knee.z)-.322)<1e-8);
  }
});

test('waiting actors rise smoothly and standing NPCs do not get a seated rig',()=>{
  const input={shelter:{x:0,z:0},direction:-1,dock:{name:'origin',at:{x:0,z:4}},index:1};
  const poses=[0,.08,.16,.24,.32,.42].map(approach=>busWaitPose({...input,approach}));
  assert.deepEqual(poses.map(p=>p.sit),[1,.84375,.5,.15625,0,0]);
  assert.ok(poses.every((p,i)=>i===0||p.z>=poses[i-1].z));
  assert.equal(busWaitPose({...input,index:4}).benchSeat,false);
});
