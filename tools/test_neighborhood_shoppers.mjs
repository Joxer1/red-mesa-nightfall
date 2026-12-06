import test from 'node:test';
import assert from 'node:assert/strict';
import {createShopperFootRoutes,createNeighborhoodShoppers,planFootLink,readNeighborhoodShoppers} from '../son-cikis/neighborhood-shoppers.mjs';
const crossing={near:{x:0,z:12.7},far:{x:0,z:23.3}},road={z:18};
const market={x:12,z:5},far=crossing.far;
const home={id:'ridge-home',out:[{x:-10,z:31},{x:-10,z:29},far]};
home.back=[...home.out].reverse();
const routes=createShopperFootRoutes({market,crossing,road});
function step(s,n,opts={enabled:true}){
  let rows;for(let i=0;i<n;i++)rows=s.tick(.1,opts);return rows||[];
}
test('static foot path steers around a building without changing road side',()=>{
  const clear=(a,b)=>Array.from({length:20},(_,i)=>{
    const u=i/19,x=a.x+(b.x-a.x)*u,z=a.z+(b.z-a.z)*u;
    return x<4||x>6||z<-.5||z>2.5;
  }).every(Boolean);
  const link=planFootLink({x:0,z:1},{x:10,z:1},{clear,allowed:p=>p.z<=2.8});
  assert.ok(link?.length>=2);
  for(const p of link)assert.ok(p.z<=2.8);
});
test('pedestrians walking opposite ways get separate lanes on the same zebra',()=>{
  const p=routes.link(far,market).find(p=>p.walkSignal);
  const q=routes.link(market,far).find(p=>p.walkSignal);
  assert.equal(p.signalLane,'far');assert.equal(q.signalLane,'near');
  assert.ok(Math.abs(p.x-q.x)>1);
});
test('resident waits at the real curb on red, finishes crossing, visits seller and walks through the same door',()=>{
  let green=false;
  const s=createNeighborhoodShoppers({homes:[home],routes,models:['office-worker'],canCross:()=>green});
  let rows=step(s,165);
  assert.equal(rows.length,1);assert.equal(rows[0].z,23.3);assert.ok(!s.crossingOccupied());
  green=true;step(s,3);assert.equal(s.crossingOccupied(),true);
  green=false;
  rows=step(s,170);
  assert.ok(s.peek());assert.ok(!s.crossingOccupied());
  const id=s.peek().id,x=s.peek().x,z=s.peek().z;
  assert.ok(s.take(id));assert.deepEqual(s.serialize(),[]);
  assert.ok(s.sendHome(id,{x,y:0,z,yaw:0}));
  rows=step(s,150,{enabled:false});assert.equal(rows[0].z,12.7);assert.equal(rows[0].id,id);
  green=true;rows=step(s,200,{enabled:false});assert.deepEqual(rows,[]);
});
test('bus rider alights on their own side, crosses to the store and boards the opposite service on the return',()=>{
  let incoming='approach',outgoing='idle',pose=null;const calls=[];
  const stop=d=>d==='home'?{id:91,stage:incoming,origin:{x:-11,z:11},destination:{x:-3,z:24.3}}
    :{id:117,stage:outgoing,origin:{x:2,z:11.1},destination:{x:-12,z:25}};
  const s=createNeighborhoodShoppers({routes,models:['yard-worker'],canCross:()=>true,
    busStop:stop,busPassenger:(d,i)=>pose?.[d]??null,reserveSeat:(d,i)=>{
      if(!['approach','boarding'].includes(stop(d).stage))return false;calls.push([d,i]);return true;
    }});
  let rows=step(s,1);assert.equal(rows.length,1);assert.deepEqual(calls,[['home',0]]);
  pose={home:{id:91,stage:'onboard',x:-9,y:.85,z:20,yaw:1}};
  rows=step(s,2);assert.equal(rows[0].mode,'bus');
  const encoded=s.serialize(),guest=createNeighborhoodShoppers({routes,models:['yard-worker']});
  guest.sync(encoded);assert.deepEqual(guest.tick(1,{guest:true}),encoded);
  pose={home:{id:91,stage:'finished',x:-3,y:0,z:24.3,yaw:1}};
  step(s,220);const r=s.peek();assert.ok(r&&s.take(r.id));
  assert.ok(s.sendHome(r.id,{...market,y:0,yaw:0}));
  step(s,125,{enabled:false});outgoing='boarding';step(s,1,{enabled:false});assert.deepEqual(calls,[['home',0],['station',0]]);
  pose={station:{id:117,stage:'finished',x:-12,y:0,z:25,yaw:-1}};rows=step(s,140,{enabled:false});
  assert.deepEqual(rows,[]);
});
test('rejects invalid and oversized neighborhood poses',()=>{
  const base={id:1,model:'office-worker',x:1,y:0,z:11,yaw:0,mode:'walk'};
  assert.equal(readNeighborhoodShoppers([base,base,{...base,id:2,x:Infinity},{...base,id:3,model:'spoof'}],['office-worker']).length,1);
  assert.equal(readNeighborhoodShoppers([{...base,mode:'bus',slot:-3,direction:'other'}],['office-worker'])[0].mode,'idle');
});
