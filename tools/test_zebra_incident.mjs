import test from 'node:test';
import assert from 'node:assert/strict';
import {statSync} from 'node:fs';
import {createShopperFootRoutes,createNeighborhoodShoppers,readNeighborhoodShoppers} from '../son-cikis/neighborhood-shoppers.mjs';
import {planStationCrossing,crossingFrame} from '../son-cikis/station-crossing.mjs';
import {selectNpcClip,timedDialogueBeat} from '../son-cikis/assets/station-scenery/npc-dialogue.mjs';
import {createZebraView} from '../son-cikis/zebra-incident.mjs';

function setup(dir=1,roll=0,model='yard-worker'){
  const road={z:18,first:26,width:8,y:0},crossing=planStationCrossing(road);
  const home=dir>0?crossing.far:crossing.near,market={x:8,z:18-9*dir};
  const routes=createShopperFootRoutes({road,crossing,market});
  const signal={phase:'green',age:0};
  const car={id:2,x:-dir*99,z:18+dir*2,phase:'cruise',direction:dir,style:'sedan',roadSpeed:14};
  let rolls=0;
  const sim=createNeighborhoodShoppers({models:[model],homes:[{id:1,out:[home]}],routes,
    traffic:{signal:()=>crossingFrame(signal),cars:()=>[car],random:()=>{rolls++;return roll;}},
    canCross:()=>signal.phase==='walk'});
  function tick(dt=.05){
    car.x+=dir*car.roadSpeed*dt;
    return sim.tick(dt,{enabled:true})[0];
  }
  for(let i=0;i<50;i++)tick();
  car.x=dir*(.64-2.37-14*1.04);
  return {sim,tick,car,home,signal,rolls:()=>rolls};
}
for(const dir of [1,-1])for(const dt of [.016,.1,.12]){
  test('swept bumper in lane '+dir+' at dt '+dt+' launches exactly one walker who returns to the light',()=>{
    const {sim,tick,home,signal,car}=setup(dir);
    let row;
    for(let i=0;i<Math.ceil(2/dt);i++){
      row=tick(dt);
      if(row.impact)break;
      assert.ok((row.x-car.x)*dir>2.36);
    }
    assert.ok(row.impact);assert.equal(row.impact.dir,dir);
    assert.equal(sim.serialize().length,1);assert.equal(row.mode,'idle');
    assert.equal(sim.crossingOccupied(),true);
    const packet=sim.serialize(),guest=setup(dir).sim;
    guest.sync(packet);
    const peer=guest.tick(dt,{guest:true})[0];tick(dt);
    assert.deepEqual(peer.impact,row.impact);assert.equal(peer.x,row.x);
    assert.equal(peer.z,row.z);assert.equal(packet[0].impact.age+dt,row.impact.age);
    for(let i=0;i<36;i++)tick();
    assert.equal(sim.crossingOccupied(),false);
    assert.ok(Math.abs(row.z-home.z)<.001);assert.equal(row.id,1);
    assert.ok(dir*row.x>5);
    for(let i=0;i<200;i++)tick();
    assert.equal(row.impact,null);assert.equal(row.mode,'idle');
    assert.equal(row.x,dir*.64);assert.equal(row.z,home.z);
    signal.phase='walk';for(let i=0;i<300;i++)tick();
    assert.equal(sim.peek()?.id,1);
  });
}
test('no second lottery per frame, no false hits on a stopped car, wrong lane, amber light or child',()=>{
  for(const reason of ['roll','stop','lane','amber','child','missing']){
    const {sim,tick,home,car,signal,rolls}=setup(1,reason==='roll'?.97:0,reason==='child'?'school-kid':'yard-worker');
    if(reason==='lane')car.z=16;
    if(reason==='amber')signal.phase='amber';
    for(let i=0;i<100;i++){
      if(i===7&&reason==='stop')car.roadSpeed=0;
      if(i===7&&reason==='missing')car.id=12;
      assert.ok(!tick().impact,reason);
    }
    assert.equal(sim.serialize()[0].z,home.z);
    assert.equal(sim.crossingOccupied(),false);
    assert.ok(rolls()<=1);
  }
});
test('guest ignores malformed impacts and both recorded Turkish cues fit the grounded beat',()=>{
  for(const [model,voice] of [['yard-worker','m'],['office-worker','f']]){
    const {sim,tick}=setup(1,0,model);
    let row;for(let i=0;i<60;i++)row=tick();
    const raw=sim.serialize();raw[0].impact.dir=4;
    assert.equal(readNeighborhoodShoppers(raw,[model])[0].impact,undefined);
    const rig={parent:{},position:row,uuid:'probe'};
    const view=createZebraView({Vector3:class{}},{listener:()=>row,bonesOf:()=>({}),context:()=>null});
    view.sync(row,rig);
    assert.equal(view.timeline({x:40,z:18}),null);
    const event=view.timeline(row),line=event.lines[0],clip=selectNpcClip(line);
    assert.equal(line.voice,voice);assert.equal(line.speaker(),rig);
    assert.equal(clip.bank,'crossing-'+voice);
    assert.ok(statSync(new URL('../son-cikis/assets/station-scenery/voices/'+clip.bank+'.mp3',import.meta.url)).size>20000);
    assert.match(clip.text,/Duktur yok mu duktur/);
    assert.ok(timedDialogueBeat([{...line,clip}],event.elapsed));
    assert.ok(line.at+clip.duration<5.62);
    view.sync(null);assert.equal(view.timeline(row),null);
  }
});
