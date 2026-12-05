import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {trafficDriverLine,newHighwayState,stationRoadPlan,stepHighway,highwaySnapshot,
  QUEUE_MELTDOWN} from '../son-cikis/station-traffic.mjs';
const road=stationRoadPlan({items:[...Array.from({length:7},(_,i)=>({part:'road-tile',
  position:[10*i-30,-.012,18],params:{length:10,width:8},rotY:90})),
  {id:'road-sedan',position:[-4,0,16]}, {id:'road-pickup',position:[26,0,20]},
  {id:'kerb-4',position:[10,0,14]}]});
const dt=.025;
const step=(state,actors,beam)=>stepHighway(state,road,dt,()=>.5,()=>false,actors,beam);
function isolated(){const state=newHighwayState();state.nextWest=state.nextEast=Infinity;return state;}
function through(id){
  return {id,direction:1,join:false,phase:'cruise',age:0,x:0,z:road.far,yaw:Math.PI/2,speed:15,honks:0,style:'sedan'};
}
function untilShout(state,actors,beam){
  const prev=state.shout?.id||0;
  for(let i=0;i<180&&(state.shout?.id||0)<=prev;i++)step(state,actors,beam);
  assert.ok(state.shout?.id>prev);
  const snapshot=JSON.parse(JSON.stringify(highwaySnapshot(state)));
  assert.equal(snapshot.cars[0].reaction.lineKey,snapshot.shout.key);
  return snapshot.shout.key;
}
test('nine distinct Turkish traffic lines have matching bounded local audio files',()=>{
  const all=new Set();
  let size=0;
  for(const context of ['blocked','glare','queue'])for(let i=1;i<=3;i++){
    const key=context+'-'+i,line=trafficDriverLine(key);
    assert.equal(typeof line,'string');
    all.add(line);
    const data=readFileSync(new URL('../son-cikis/assets/police-open/traffic-voices/'+key+'.mp3',import.meta.url));
    assert.ok(data.subarray(0,3).toString()==='ID3'||data[0]===255);
    size+=data.length;
  }
  assert.equal(all.size,9);
  assert.ok(size<90000);
  for(const key of [null,'constructor','../blocked-1','queue-0','blocked-4','glare-2.mp3','blocked-1\n'])assert.equal(trafficDriverLine(key),null);
});
test('repeated obstructions rotate lines from the host instead of repeating the same shout',()=>{
  const state=isolated(), keys=[];
  for(let i=0;i<4;i++){
    state.cars=[through(11+i)];
    keys.push(untilShout(state,[{id:'walker',x:6,z:road.far}]));
  }
  assert.deepEqual(keys,['blocked-1','blocked-2','blocked-3','blocked-1']);
});
test('oncoming high beams and long pump queue announcements choose matching context',()=>{
  const glare=isolated(), car=through(11);
  glare.cars=[car];
  assert.equal(untilShout(glare,[],{x:27,z:car.z,yaw:-Math.PI/2}),'glare-1');
  const queue=isolated();
  queue.queue=[4];queue.cars=[{...through(4),direction:-1,style:'visitor',phase:'waiting',
    x:road.pullEnd,z:road.holdZ,yaw:-Math.PI/2,honks:2,wait:QUEUE_MELTDOWN.wait}];
  assert.equal(untilShout(queue,[]),'queue-1');
});
