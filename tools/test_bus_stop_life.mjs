import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BUS_DOCK_OFFSET,BUS_SHELTER_SEAT_Y,busExcessDelay,busWaitPose,BUS_LATE_AT} from '../son-cikis/bus-stop-life.mjs';
import {busPassengerCue,busMarketPassengerCue} from '../son-cikis/bus-passengers.mjs';
import {homePlan,homeTravelState,syncHomeBusSnapshot,homeBusSnapshot,homeBusStopAt} from '../son-cikis/station-home.mjs';

test('both approaches pull up clear of the shelter canopy but still in boarding range',()=>{
  const plan=homePlan();
  for(const [key,stop,sign] of [['station',plan.stationStop,-1],['home',plan.homeStop,1]]){
    const center=plan.roadZ+sign*BUS_DOCK_OFFSET;
    const bodyHalf=(2.53/2)*(6.10/6.1826);
    assert.ok(Math.abs(stop.z-center)-bodyHalf-1.445>.8);
    assert.equal(homeBusStopAt(plan,{x:stop.x+1.25,z:center+sign*1.50}),key);
  }
  for(const stop of [plan.stationArrival,plan.homeArrival])
    assert.ok(Math.abs(stop.z-plan.roadZ)-BUS_DOCK_OFFSET-1.25-1.445>.13);
});

test('two passengers plant against separate bench targets and overflow stays standing',()=>{
  for(const direction of [-1,1]){
    const args={shelter:{x:10,z:20},direction,dock:{name:'origin',at:{x:11.3,z:17}},trip:1,age:1.16};
    const a=busWaitPose({...args,index:1}),b=busWaitPose({...args,index:2}),
      hold=busWaitPose({...args,index:4});
    assert.equal(a.sit,1);assert.equal(b.sit,1);assert.equal(hold.sit,0);
    assert.equal(a.cushion.y,BUS_SHELTER_SEAT_Y);
    assert.ok(Math.abs(a.x-b.x)>2.5);assert.ok(Math.abs(hold.x-args.shelter.x)>3);
    assert.ok(hold.waitPerformance.smoke&&hold.waitPerformance.light>.8);
    const middle=busWaitPose({...args,index:1,approach:.15});
    assert.ok(middle.sit>0&&middle.sit<1);
    const end=busWaitPose({...args,index:1,approach:1});
    assert.equal(end.sit,0);assert.equal(end.x,args.dock.at.x);assert.equal(end.z,args.dock.at.z);
    const board=busWaitPose({...args,index:4,approach:.5});
    assert.equal(board.waitPerformance.smoke,false);
  }
});

test('route time is not late; authority can add only missing travel time and guest keeps the cue timestamp',()=>{
  assert.equal(busExcessDelay(0,.25,.25,false),0);
  assert.equal(busExcessDelay(0,.25,.20,true),.25-.20);
  const host={...homeTravelState(),phase:'approach',trip:1,from:'station',elapsed:2.1,service:true,
    crossingHold:true,delayOrigin:4.2,complaintOriginAt:2.1+BUS_LATE_AT};
  const guest=homeTravelState();
  assert.equal(syncHomeBusSnapshot(guest,homeBusSnapshot(host)),true);
  assert.equal(guest.complaintOriginAt,host.complaintOriginAt);
  const a={shelter:{x:0,z:9},dock:{name:'origin',at:{x:0,z:5}},direction:1,index:1,age:6,trip:1};
  assert.equal(busWaitPose(a).waitPerformance.annoyed,false);
  assert.deepEqual(busWaitPose({...a,complaintAge:host.elapsed+host.delayOrigin-host.complaintOriginAt}),
    busWaitPose({...a,complaintAge:guest.elapsed+guest.delayOrigin-guest.complaintOriginAt}));
  assert.equal(busWaitPose({...a,complaintAge:8}).waitPerformance.annoyed,false);
});

test('regular overflow boards before a ten-second departure and reserved rider uses its place',()=>{
  const s={phase:'boarding',service:true,marketMask:0,dwell:0};
  assert.equal(busPassengerCue(s,4,4).mode,'wait');
  assert.equal(busPassengerCue(s,6.4,4).mode,'gather');
  assert.equal(busPassengerCue(s,9.8,4).mode,'seated');
  assert.equal(busPassengerCue({...s,marketMask:2},4,4),null);
  assert.equal(busMarketPassengerCue({...s,marketMask:2},4,1).mode,'gather');
});
