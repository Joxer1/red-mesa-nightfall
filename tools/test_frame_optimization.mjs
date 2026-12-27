import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roomFrameDecision,unchangedCratePose,sameShelfPlacements,spatialBatches,terrainGridBatches} from '../son-cikis/frame-optimization.mjs';

test('an idle room retains all avatar pose packets while halving repeated world packets',()=>{
  let lastPose=0,lastWorld=0,poses=0,worlds=0;
  for(let t=17;t<=6800;t+=17){
    const next=roomFrameDecision({now:t,lastPose,lastWorld,host:true});
    if(next.pose){lastPose=t;poses++;}
    if(next.world){lastWorld=t;worlds++;}
  }
  assert.equal(poses,100);assert.equal(worlds,50);
});
test('movement, transactions, joins and action changes keep the original timing and packet type',()=>{
  const base={now:67,lastPose:0,lastWorld:0,host:true};
  assert.deepEqual(roomFrameDecision({...base,live:true}),{pose:true,world:true});
  assert.deepEqual(roomFrameDecision({...base,now:8,force:true}),{pose:true,world:true});
  assert.deepEqual(roomFrameDecision({...base,now:8,changed:true}),{pose:true,world:true});
  assert.deepEqual(roomFrameDecision({...base,now:8,host:false,force:true}),{pose:true,world:false});
  assert.deepEqual(roomFrameDecision({now:8,host:true,force:true}),{pose:true,world:true});
});
test('position equality avoids rebuilding stable shop stock but does not suppress real changes',()=>{
  const parent={},position={x:2,y:1.5,z:-3};
  const crate={parent,position,rotation:{y:1.2}};
  assert.ok(unchangedCratePose(crate,parent,{...position},1.2));
  assert.equal(unchangedCratePose(crate,parent,{...position,x:2.01},1.2),false);
  assert.equal(unchangedCratePose(crate,{},position,1.2),false);
  assert.equal(unchangedCratePose(crate,parent,position,1.25),false);
  const shelf={installed:['shelf-0'],available:1,poses:{'shelf-0':{x:2,z:3,turn:1}}};
  assert.ok(sameShelfPlacements(shelf,structuredClone(shelf)));
  assert.equal(sameShelfPlacements(shelf,{...shelf,available:2}),false);
  assert.equal(sameShelfPlacements(shelf,{...shelf,poses:{'shelf-0':{x:2,z:3,turn:3}}}),false);
});
test('spatial partitions keep all roadside coordinates and never cross a cell',()=>{
  const poses=[{x:-61,z:0},{x:-2,z:18},{x:1,z:-20},{x:14,z:-20},{x:101,z:7}];
  const rows=spatialBatches(poses,40);
  assert.equal(rows.length,4);assert.deepEqual(new Set(rows.flat()),new Set(poses));
  assert.ok(rows.every(group=>group.every(p=>Math.floor(p.x/40)===Math.floor(group[0].x/40)&&Math.floor(p.z/40)===Math.floor(group[0].z/40))));
});
test('terrain chunks cover every original cell exactly once, including odd edge sizes',()=>{
  const cells=terrainGridBatches(83,47,12,9),cover=new Uint8Array(83*47);
  for(const c of cells)for(let z=c.z;z<c.z+c.depth;z++)for(let x=c.x;x<c.x+c.width;x++)cover[z*83+x]++;
  assert.equal(cover.length,83*47);assert.ok(cover.every(n=>n===1));
});

test('real Three batch preserves authored world transforms, materials and non-opaque objects',async()=>{
  const T=await import('three'),{mergeGeometries}=await import('three/addons/utils/BufferGeometryUtils.js');
  const {mergeOpaqueScenery}=await import('../son-cikis/frame-optimization.mjs');
  const parent=new T.Group(),holder=new T.Group();
  parent.add(holder);parent.position.set(5,0,-4);holder.rotation.y=.24;
  const solid=new T.MeshStandardMaterial(),transparent=new T.MeshStandardMaterial({transparent:true,opacity:.4});
  const geo=new T.BoxGeometry(1,1,1);
  const a=new T.Mesh(geo,solid),b=new T.Mesh(geo,solid),glass=new T.Mesh(geo,transparent);
  a.position.set(0,0,1);b.position.set(2,0,1);glass.position.x=1;
  holder.add(a,b,glass);parent.updateMatrixWorld(true);
  const before=new T.Box3().setFromObject(a).union(new T.Box3().setFromObject(b));
  const saved=mergeOpaqueScenery(T,mergeGeometries,parent,[holder]);
  assert.equal(saved,1);assert.equal(a.layers.mask,0);assert.equal(b.layers.mask,0);assert.equal(glass.layers.mask,1);
  const batch=parent.children.find(o=>o.name==='Static opaque scene batch');
  assert.equal(batch.material,solid);assert.equal(batch.geometry.index.count,geo.index.count*2);
  const after=new T.Box3().setFromObject(batch);
  assert.ok(before.min.distanceTo(after.min)<1e-5&&before.max.distanceTo(after.max)<1e-5);
});

test('actual Three road chunk bounds cull independently with all authored tiles intact',async()=>{
  const T=await import('three'),{buildRoadExtension}=await import('../son-cikis/station-traffic.mjs');
  const root=new T.Group(),model=new T.Mesh(new T.BoxGeometry(10,.05,5),new T.MeshStandardMaterial());
  const tiles=Array.from({length:30},(_,i)=>i*10-150);
  const group=buildRoadExtension(T,root,model,{tiles,length:10,z:7,y:0,width:5,yaw:0});
  assert.ok(group.children.length>3);
  assert.equal(group.children.reduce((n,m)=>n+m.count,0),30);
  assert.ok(group.children.every(m=>m.boundingSphere.radius<23));
});

test('immutable world branches retain exact transforms and bounds while moving children elsewhere update',async()=>{
  const T=await import('three'),{freezeStaticWorldBranch}=await import('../son-cikis/frame-optimization.mjs');
  const scene=new T.Scene(),world=new T.Group(),scenery=new T.Group(),moving=new T.Group();
  const mesh=new T.Mesh(new T.BoxGeometry(1,2,3),new T.MeshStandardMaterial());
  scene.add(world);world.add(scenery,moving);scenery.add(mesh);
  scenery.position.set(5,2,-4);scenery.rotation.y=.37;mesh.position.set(-1,.5,4);mesh.scale.set(.9,1.8,.45);
  scene.updateMatrixWorld(true);
  const original=mesh.matrixWorld.elements.slice(),bounds=new T.Box3().setFromObject(scenery);
  scene.matrixAutoUpdate=false;world.matrixAutoUpdate=false;
  freezeStaticWorldBranch(scenery);
  assert.equal(scenery.matrixWorldAutoUpdate,false);assert.equal(mesh.matrixAutoUpdate,false);
  for(let i=0;i<20;i++){moving.position.x=i*2;scene.updateMatrixWorld();}
  assert.deepEqual(mesh.matrixWorld.elements,original);assert.equal(moving.matrixWorld.elements[12],38);
  const after=new T.Box3().setFromObject(scenery);assert.ok(bounds.equals(after));
});

test('static world optimization leaves newly mounted and detached live actors updating',async()=>{
  const T=await import('three'),{freezeStaticWorldBranch}=await import('../son-cikis/frame-optimization.mjs');
  const scene=new T.Scene(),world=new T.Group(),environment=new T.Group();
  scene.add(world);world.add(environment);
  scene.updateMatrixWorld(true);scene.matrixAutoUpdate=false;world.matrixAutoUpdate=false;
  freezeStaticWorldBranch(environment);
  const actor=new T.Group(),hand=new T.Object3D();actor.add(hand);
  actor.position.set(3,0,2);hand.position.y=1.6;
  world.add(actor);scene.updateMatrixWorld();
  assert.equal(hand.matrixWorld.elements[13],1.6);assert.equal(hand.matrixWorld.elements[12],3);
  scene.add(actor);actor.position.x=7;scene.updateMatrixWorld();
  assert.equal(hand.matrixWorld.elements[12],7);
  world.add(actor);actor.position.x=9;scene.updateMatrixWorld();
  assert.equal(hand.matrixWorld.elements[12],9);
  world.remove(environment);world.add(environment);scene.updateMatrixWorld();
  assert.equal(environment.matrixWorld.elements[15],1);
  assert.equal(actor.matrixWorldAutoUpdate,true);
});
