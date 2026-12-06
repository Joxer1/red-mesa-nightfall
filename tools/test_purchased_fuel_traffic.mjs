import test from 'node:test';
import assert from 'node:assert/strict';
import {newHighwayState,stationRoadPlan,stepHighway,restoreHighway} from '../son-cikis/station-traffic.mjs';
const layout={items:[...Array.from({length:7},(_,i)=>({id:'road-'+i,part:'road-tile',position:[10*i-30,-.012,18],params:{length:10,width:8},rotY:90})),
  {id:'road-sedan',position:[-4,0,16]},{id:'road-pickup',position:[26,0,20]},
  {id:'kerb-1',position:[-20,0,14]},{id:'kerb-4',position:[10,0,14]},{id:'bay-patio-0',position:[5,0,-5.5]},{id:'bay-patio-1',position:[7.7,0,-5.5]},
  ...[['a1',-4.4,-2.8],['a2',-7.6,-2.8],['b1',-4.4,4.8],['b2',-7.6,4.8]].map(([id,x,z])=>({id:'pump-'+id,part:'fuel-pump',position:[x,.18,z]}))]};
const road=stationRoadPlan(layout);
test('closed fuel pumps never create customers but ordinary directions and traffic timings persist',()=>{
  const closed=newHighwayState(),open=newHighwayState();
  for(let frame=0;frame<1600;frame++){
    stepHighway(closed,road,.10,()=>.5,()=>false,[],null,1,{fuelPumps:0});
    stepHighway(open,road,.10,()=>.5,()=>false,[],null,1,{fuelPumps:4});
    assert.equal(closed.queue.length,0);
    assert.ok(closed.cars.every(car=>!car.join&&car.style!=='visitor'));
  }
  assert.ok(closed.eastTrips>4&&closed.westTrips>4&&open.queue.length>=2);
  const saved=newHighwayState();
  restoreHighway(saved,road,{version:1,queued:3},1,[],()=>false,()=>.5,0);
  assert.equal(saved.queue.length,0);assert.equal(saved.resumeDemand,0);
  assert.ok(saved.cars.some(car=>car.direction>0)&&saved.cars.some(car=>car.direction<0));
});
test('progressive purchases enlarge the station queue without resetting existing vehicles',()=>{
  const state=newHighwayState();
  for(let i=0;i<220;i++)stepHighway(state,road,.1,()=>.5,()=>false,[],null,1,{fuelPumps:1});
  assert.equal(state.queue.length,1);
  const id=state.queue[0],serial=state.serial;
  for(let i=0;i<400;i++)stepHighway(state,road,.1,()=>.5,()=>false,[],null,1,{fuelPumps:4});
  assert.equal(state.queue[0],id);
  assert.ok(state.queue.length>1&&state.serial>serial);
});
test('independent fueled bays preserve purchases, authority and queued vehicle handoff',async()=>{
  const THREE=await import('three');
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const {createForecourt}=await import('../son-cikis/forecourt.js');
  const oldLoad=GLTFLoader.prototype.loadAsync,oldDoc=globalThis.document,oldRandom=Math.random,oldFetch=globalThis.fetch;
  GLTFLoader.prototype.loadAsync=()=>new Promise(()=>{});
  const screen=new Proxy({},{get:(_,key)=>key==='measureText'?()=>({width:10}):()=>{}});
  globalThis.document={getElementById:()=>null,createElement:()=>({getContext:()=>screen})};
  Math.random=()=>.53;globalThis.fetch=()=>new Promise(()=>{});
  try{
    const root=new THREE.Group(),collisionBoxes=[],live=[];
    let unlocked=[],workers={},credits=0;
    const make=(stage,blocks)=>createForecourt({layout,root:stage,models:new Map(),collisionBoxes:blocks,credit:()=>credits++,notice:()=>{},onPark:()=>{},
      getUnlockedPumps:()=>unlocked,getPumpWorkers:()=>workers});
    const game=make(root,collisionBoxes),remote=make(new THREE.Group(),[]);
    const run=(seconds,each=()=>{})=>{for(let i=0;i<seconds*10;i++){game.tick(.1,[],1);each();}};
    run(15);
    assert.deepEqual(game.snapshot().bays,[]);
    unlocked=['pump-b1'];
    run(37,()=>{assert.ok(game.snapshot().bays.every(bay=>bay.pumpId==='pump-b1'));});
    const initial=game.snapshot().bays[0];
    assert.equal(initial?.phase,'waiting');assert.equal(initial.pumpId,'pump-b1');
    unlocked=['pump-a1','pump-a2','pump-b1','pump-b2'];workers={'pump-a2':true};
    run(28,()=>{
      const packet=game.snapshot();assert.ok(packet.bays.some(bay=>bay.id===initial.id&&bay.pumpId===initial.pumpId));
      for(const sale of packet.bays)if(!live.includes(sale.pumpId))live.push(sale.pumpId);
      remote.sync(packet);
      assert.deepEqual(remote.snapshot().bays,packet.bays);
    });
    assert.ok(live.length>=2);
    assert.equal(live[1],'pump-a2','first eligible staffed bay gets priority');
    assert.equal(game.saleDetails(initial.id).id,initial.id);
    assert.equal(game.act(initial.id,'player','talk',{x:150,z:126},0),'far');
    assert.equal(game.act(9999,'player','talk',{x:0,z:0},0),'stale');
    assert.ok(credits<=1,'only the hired worker can finish a sale automatically');
  }finally{GLTFLoader.prototype.loadAsync=oldLoad;globalThis.document=oldDoc;Math.random=oldRandom;globalThis.fetch=oldFetch;}
});
