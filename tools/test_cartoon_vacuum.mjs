import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCartoonVacuum,captureVacuumDriver,wreckVacuumCar,stepVacuumCar,vacuumCarExpired,vacuumVehicleFrame,vacuumDriverFrame} from '../son-cikis/cartoon-vacuum.mjs';
const player={x:0,y:0,z:0,yaw:0,headYaw:0},target={id:2,x:0,y:0,z:-4},car={id:2,phase:'road-punch',punch:{dynamic:true,stage:'chase',x:0,z:-4,yaw:0},x:2,z:-4,yaw:0};
function charge(g,id='a'){for(let i=0;i<48;i++)g.charge(id,.25,true);}
function advance(g,seconds=1,vehicles=[],hit=()=>false,blocked=()=>false){for(let t=0;t<seconds;t+=.05)g.tick(.05,vehicles,hit,blocked);}
test('fuel only increases airborne, fills after twelve seconds, equips then can stow without losing fuel',()=>{const g=createCartoonVacuum();for(let i=0;i<100;i++)g.charge('a',.25,false);assert.equal(g.player('a').fuel,0);charge(g);assert.equal(g.player('a').ready,true);assert.equal(g.player('a').equipped,true);assert.equal(g.player('b').fuel,0);g.toggle('a');assert.equal(g.player('a').equipped,false);assert.equal(g.player('a').fuel,1);g.toggle('a');assert.equal(g.player('a').equipped,true);});
test('only unobstructed targeted enemies are captured; host validates target, cooldown and capacity',()=>{const g=createCartoonVacuum();charge(g);assert.equal(g.use('a',player,[target],()=>true,()=>true),null);assert.equal(g.use('a',player,[{...target,z:4}],()=>true),null);assert.equal(g.use('a',player,[target],()=>false),null);for(let i=0;i<5;i++){assert.equal(g.use('a',player,[target],()=>true),'capture');assert.equal(g.use('a',player,[target],()=>true),null);advance(g);}assert.equal(g.player('a').captured,5);assert.equal(g.use('a',player,[target],()=>true),'launch');assert.equal(g.player('a').fired,1);});
test('five total shots clear the tool and fuel; equip toggle preserves ammunition, snapshot matches guest',()=>{const g=createCartoonVacuum();charge(g);for(let i=0;i<5;i++){g.use('a',player,[target],()=>true);advance(g);}g.toggle('a');assert.equal(g.use('a',player,[],()=>true),null);g.toggle('a');const copy=createCartoonVacuum();copy.sync(g.snapshot());assert.deepEqual(copy.snapshot(),g.snapshot());for(let i=0;i<5;i++){assert.equal(g.use('a',player,[],()=>false),'launch');advance(g,.5);}assert.equal(g.player('a').ready,false);assert.equal(g.player('a').fuel,0);charge(g);assert.equal(g.player('a').ready,true);assert.equal(g.player('a').captured,0);assert.equal(g.player('a').fired,0);});
test('projectiles detect the first eligible traffic car and retire after impact or distance limit',()=>{const g=createCartoonVacuum();charge(g);g.use('a',player,[target],()=>true);advance(g);g.use('a',player,[],()=>true);let seen=[];advance(g,2,[{id:3,x:0,z:-6},{id:4,x:0,z:-9}],v=>{seen.push(v.id);return true;});assert.deepEqual(seen,[3]);assert.equal(g.snapshot().shots.length,0);});
test('vacuum capture accepts only active angry drivers, shrinks driver, disables seat and cleans empty car',()=>{const c=structuredClone(car);assert.equal(captureVacuumDriver({...c,punch:{...c.punch,stage:'down'}},player),false);assert.equal(captureVacuumDriver(c,player),true);assert.equal(c.phase,'vacuum-capture');assert.equal(c.punch,null);assert.equal(vacuumDriverFrame(c.vacuum,0).scale,1);assert.ok(vacuumDriverFrame(c.vacuum,.7).scale<.3);stepVacuumCar(c,.8);assert.equal(c.phase,'vacuum-empty');stepVacuumCar(c,15);assert.equal(vacuumCarExpired(c),true);});
test('wreck has visible ballistic arc, full roll, stable landing and delayed cleanup',()=>{const c=structuredClone(car);assert.equal(wreckVacuumCar(c,{dx:1,dz:0}),true);assert.equal(c.phase,'vacuum-wreck');assert.equal(wreckVacuumCar(c,{dx:1,dz:0}),false);assert.ok(vacuumVehicleFrame(c.vacuum,.75).lift>4);assert.ok(vacuumVehicleFrame(c.vacuum,1.5).lift<1e-12);stepVacuumCar(c,1.5);const x=c.x;stepVacuumCar(c,5);assert.equal(c.x,x);assert.equal(vacuumCarExpired(c),false);stepVacuumCar(c,10);assert.equal(vacuumCarExpired(c),true);});
test('original Blender glTF is binary and compact; licensed audio is present',()=>{const b=readFileSync(new URL('../son-cikis/assets/station-scenery/cartoon-vacuum.glb',import.meta.url));assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(4),2);assert.ok(b.length<500000);const json=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));assert.ok(json.meshes.length>=15);for(const f of ['splat.mp3','suction.mp3','yell-m.mp3','yell-f.mp3'])assert.ok(readFileSync(new URL('../son-cikis/assets/station-scenery/cartoon-vacuum/'+f,import.meta.url)).length<16000);assert.match(readFileSync(new URL('../son-cikis/assets/station-scenery/cartoon-vacuum/CREDITS.md',import.meta.url),'utf8'),/CC0/);});

test('wreck cartwheel settles without a visible rotation jump',()=>{const v={x:0,z:0,yaw:0,dx:1,dz:0};const a=vacuumVehicleFrame(v,1.4999),b=vacuumVehicleFrame(v,1.5);assert(Math.abs(a.roll-b.roll)<.005);assert(Math.abs(b.roll-(Math.PI*2+.32))<1e-12);});

test('cartoon capture follows curved path, stretches and shrinks without changing authoritative duration',()=>{
 const c=structuredClone(car);captureVacuumDriver(c,{x:0,y:1.15,z:-.55});
 const a=vacuumDriverFrame(c.vacuum,0),b=vacuumDriverFrame(c.vacuum,.2),d=vacuumDriverFrame(c.vacuum,.4),e=vacuumDriverFrame(c.vacuum,.8);
 assert.equal(a.x,0);assert.equal(a.z,-4);assert.equal(a.scaleY,1);
 assert.notEqual(b.x,0);assert.ok(d.scaleY>1.5);assert.ok(d.scaleX<.7);assert.ok(d.lift>.6);
 assert.ok(Math.abs(e.z+.55)<1e-9);assert.equal(e.visible,false);assert.ok(e.scale<.04);
 assert.equal(vacuumDriverFrame(c.vacuum,.799).visible,true);
});
test('three reusable VFX batches form moving rings, streaks and ball, bound capacity and clear stale objects',async()=>{
 const T=await import('three'),{createVacuumView}=await import('../son-cikis/cartoon-vacuum.mjs');
 const root=new T.Group(),view=createVacuumView(T,root),group=root.children[0];
 const [balls,dots,arcs]=group.children,evt={id:1,kind:'capture',x:0,y:0,z:-4,tx:0,ty:1.15,tz:-.55,age:.56};
 view.draw({shots:[],events:[evt]});
 assert.equal(balls.count,3);assert.ok(dots.count>=15);assert.ok(arcs.count>=4);
 const a=new T.Matrix4(),b=new T.Matrix4();arcs.getMatrixAt(0,a);
 view.draw({shots:[],events:[{...evt,age:.6}]});arcs.getMatrixAt(0,b);assert.notDeepEqual(a.toArray(),b.toArray());
 view.draw({shots:Array.from({length:24},(_,i)=>({x:i,y:0,z:0})),events:Array.from({length:32},(_,i)=>({...evt,id:i}))});
 assert.ok(group.children.every(o=>o.count<=o.instanceMatrix.count));assert.equal(group.children.length,3);
 view.draw({shots:[],events:[{...evt,age:1.15}]});assert.deepEqual(group.children.map(o=>o.count),[0,0,0]);
 view.draw({shots:[],events:[]});assert.deepEqual(group.children.map(o=>o.count),[0,0,0]);
});
