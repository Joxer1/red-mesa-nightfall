import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampDay,campFrame,createCampRoutine,planCampMap} from '../son-cikis/desert-routines.mjs';
import {campFoleyCues} from '../son-cikis/camp-foley.mjs';

const map=planCampMap({z:18,width:8,approach:10});
test('scenery-only survey never needs an actor to render the next six seconds',()=>{
  const host=createCampRoutine({map}),guest=createCampRoutine({map});
  const seed=10,phase=createCampDay(map,seed,0,{surveyMode:3}).find(p=>p.activity==='survey');
  assert.ok(host.sync({seed,day:0,ageMs:Math.round((phase.end-6.2)*1000),mode:3,profile:1,active:true}));
  for(let i=0;i<120;i++){
    const near=host.tick(.05,{hour:12,observed:true});
    assert.ok(guest.sync(host.snapshot()));
    const far=guest.tick(0,{guest:true,sample:()=>'props'});
    assert.equal(far.phase.activity,'survey');
    assert.equal(far.id,near.id);
    assert.equal(near.frame.actors.length,2);
    assert.equal(far.frame.actors.length,0);
    assert.deepEqual(campFoleyCues(far.phase,far.frame),[]);
  }
});
test('a torch still clicks up close, and scenery-only frames keep the hare cues',()=>{
  const phase={activity:'survey'};
  assert.deepEqual(campFoleyCues(phase,{actors:[{lamp:1}]}),[{id:'click',at:.19,actor:0}]);
  assert.deepEqual(campFoleyCues(phase,{actors:[{lamp:0}]}),[]);
  assert.deepEqual(campFoleyCues(phase,null),[]);
  assert.equal(campFoleyCues({activity:'chase'},{actors:[]}).filter(c=>c.hare).length,6);
});
test('every daily phase can run without allocating a distant character pose',()=>{
  for(const profile of [1,2,3])for(const surveyMode of [1,2,3]){
    for(const phase of createCampDay(map,28,0,{profile,surveyMode})){
      const frame=campFrame(map,phase,.15,{dark:surveyMode!==3,sampleActors:false});
      assert.deepEqual(frame.actors,[]);
      assert.ok(campFoleyCues(phase,frame).every(c=>c.hare));
    }
  }
});
