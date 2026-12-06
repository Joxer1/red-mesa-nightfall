import {test} from 'node:test';
import assert from 'node:assert/strict';
import {campDouseFrame,campWaterPoint,CAMP_DOUSE_WATER_AT,CAMP_DOUSE_HISS_AT} from '../son-cikis/camp-douse.mjs';
import {createCampDay,campFrame,planCampMap} from '../son-cikis/desert-routines.mjs';
import {campFoleyCues,makeCampFoleySample} from '../son-cikis/camp-foley.mjs';

test('all real campsite schedules pour before visible flames begin to die',()=>{
  const map=planCampMap({z:10,width:5});
  for(const profile of [1,2,3])for(let choice=1;choice<=4;choice++){
    const phase=createCampDay(map,choice,4,{profile}).find(p=>p.activity==='bank-fire');
    assert.ok(phase.duration>=4.94);
    assert.equal(campFrame(map,phase,1.9).fire,1);
    const pour=campFrame(map,phase,CAMP_DOUSE_HISS_AT);
    assert.ok(pour.douse.pour>.6&&pour.douse.tilt>.85);
    assert.equal(pour.fire,1);
    const end=campFrame(map,phase,4.99);
    assert.equal(end.fire,0);assert.equal(end.douse.pour,0);assert.equal(end.douse.lift,0);
    assert.deepEqual(campFoleyCues(phase,pour).map(x=>x.at),[CAMP_DOUSE_WATER_AT,CAMP_DOUSE_HISS_AT]);
  }
});
test('water is welded to the lip and reaches actual ash; audio is non-silent',()=>{
  const spout={x:-.55,y:1.18,z:.51},hearth={x:0,y:.18,z:0};
  assert.deepEqual(campWaterPoint(spout,hearth,0,.7),spout);
  assert.deepEqual(campWaterPoint(spout,hearth,1),hearth);
  for(let i=1;i<=10;i++){
    const y=campWaterPoint(spout,hearth,i/10).y;
    assert.ok(y>=.18&&y<1.18);
  }
  assert.ok(campDouseFrame(3.2).steam>.7);
  for(const key of ['water','steam']){
    const f=makeCampFoleySample(key,8000);
    assert.ok(f.length>=7200&&Math.max(...f)>.018);
  }
});
