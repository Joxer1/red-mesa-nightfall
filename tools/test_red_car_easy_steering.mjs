import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createRedCar,PLAYER_VEHICLES,redCarCollides,redCarWheelAngles} from '../son-cikis/player-car.mjs';

const origin={x:0,z:0,yaw:0},bounds={minX:-220,maxX:220,minZ:-220,maxZ:220};
const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const controlsSrc=page.slice(page.indexOf('function readRedCarControls('),page.indexOf('function settleObservedRedCarExit('));
const inputs=(keys={},mobileMove={x:0,y:0},active=true,hidden=false,mobileSprint=false,owned=true,ready=true)=>runInNewContext('('+controlsSrc.trim()+')',{keys,mobileMove,gameActive:active,document:{hidden},mobileSprint,MOBILE_GPU_MODE:Boolean(mobileMove.x||mobileMove.y||mobileSprint),mobileWorldInputReady:()=>ready,joystickPointerId:owned?1:null})();
const radius=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z)/(2*Math.sin(Math.abs(b.yaw-a.yaw)/2));
function rig(speed=0,gear='D1',profile=Object.keys(PLAYER_VEHICLES)[0],heading=0){
 const parked={...origin,yaw:heading};
 const car=createRedCar(parked,[],{vehicleId:profile});
 car.activate();assert.equal(car.enter('driver',parked),'ok');
 car.sync({...car.snapshot(),ready:true,speed,gear});
 let clock=0;
 function drive(seconds,control,rate=60,blocks=[]){
  for(let n=0;n<Math.round(seconds*rate);n++){
   clock+=1000/rate;car.input('driver',control,clock);car.step(1/rate,clock,bounds,blocks);
   assert.ok(!redCarCollides(car.pose,bounds,blocks));
  }
  return {...car.pose};
 }
 return {car,drive};
}
test('actual game keyboard and mobile controls take a tight turn in forward and reverse',()=>{
 for(const [keys,mob,sign] of [[{KeyW:true,KeyA:true},{x:0,y:0},1],[{ArrowUp:true,ArrowRight:true},{x:0,y:0},-1],[{}, {x:-1,y:-1},1]]){
  const control=inputs(keys,mob);
  assert.equal(control.gas,1);assert.equal(control.steer,sign);
  const {drive}=rig();
  const a=drive(3,control),b=drive(1,control);
  assert.ok(Math.abs(b.speed-5.15)<.01);
  assert.ok(radius(a,b)<3.10);
  assert.ok(Math.sign(b.yaw)===sign);
  assert.ok(Math.sign(redCarWheelAngles(b.steering).left)===sign);
 }
 const reverseInput=inputs({KeyS:true,KeyA:true});
 const reverse=rig(-4,'R');
 const a=reverse.drive(3,reverseInput),b=reverse.drive(1,reverseInput);
 assert.ok(b.speed<0&&Math.abs(b.speed+4.55)<.01&&b.yaw<0);
 assert.ok(radius(a,b)<2.95);
 assert.equal(inputs({KeyW:true},{x:0,y:0},true,true).brake,true);
});
test('all owned vehicle types keep a practical corner radius rather than speeding through the turn',()=>{
 for(const profile of Object.keys(PLAYER_VEHICLES)){
  const {drive}=rig(0,'D1',profile),c=inputs({KeyW:true,KeyA:true});
  const a=drive(3,c),b=drive(1,c);
  assert.ok(b.speed<=5.16,profile+' corner speed');
  assert.ok(radius(a,b)<3.45,profile+' corner radius');
 }
});
test('brief high-speed steering stays stable; held corner eases to tight speed and release restores acceleration',()=>{
 const {drive}=rig(15,'D4');
 const brief=drive(1,inputs({KeyW:true,KeyA:true}));
 assert.ok(brief.speed>14.7,'no automatic brake in a brief evasive turn');
 const sustained=drive(4,inputs({KeyW:true,KeyA:true}));
 assert.ok(Math.abs(sustained.speed-5.15)<.025,'held steering eases to turn speed');
 assert.ok(sustained.yaw>brief.yaw);
 const release=drive(1.6,inputs({KeyW:true}));
 assert.ok(release.speed>10&&Math.abs(release.steering)<.001);
 const straight=drive(2.5,inputs({KeyW:true}));
 assert.ok(straight.speed>16.9);
});
test('30/60 Hz corner assist is deterministic and tight turns do not tunnel through obstacles',()=>{
 const desktop=rig(),phone=rig(),control=inputs({KeyW:true,KeyA:true});
 const a=desktop.drive(4,control,60),b=phone.drive(4,control,30);
 assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.20);
 assert.ok(Math.abs(a.yaw-b.yaw)<.07);
 const blocked=rig(),wall=[{x:2.4,z:4.3,halfX:.25,halfZ:3}];
 const end=blocked.drive(4,control,60,wall);
 assert.ok(!redCarCollides(end,bounds,wall));
 assert.ok(end.speed<.2,'car stops at obstructed turn');
});

test('normal mobile stick diagonal keeps simultaneous full acceleration and steering; intermediate input stays analogue',()=>{
 const diagonal=Math.SQRT1_2;
 for(const side of [-1,1]){
   const c=inputs({}, {x:-side*diagonal,y:-diagonal});
   assert.ok(Math.abs(c.gas-1)<1e-6);
   assert.ok(Math.abs(c.steer-side)<1e-6);
   const reverse=inputs({}, {x:-side*diagonal,y:diagonal});
   assert.ok(Math.abs(reverse.gas+1)<1e-6);
   assert.ok(Math.abs(reverse.steer-side)<1e-6);
 }
 const soft=inputs({}, {x:-.35,y:-.35});
 assert.ok(soft.gas>.35&&soft.gas<.50);
 assert.equal(soft.gas,soft.steer);
 const pureForward=inputs({}, {x:0,y:-.54});
 assert.equal(pureForward.gas,.54);assert.equal(pureForward.steer,0);
 const pureTurn=inputs({}, {x:-.54,y:0});
 assert.equal(pureTurn.gas,0);assert.equal(pureTurn.steer,.54);
});
test('moderate and urban-speed turns remain responsive at all headings, both directions and vehicle profiles',()=>{
 // Rotate the entire test through cardinal and diagonal directions. The
 // physical steering result must be independent of map heading.
 for(const vehicleId of Object.keys(PLAYER_VEHICLES)){
   for(const speed of [7,9,10,12]){
     for(const yaw of [0,Math.PI/4,Math.PI/2,Math.PI,Math.PI*1.5]){
       for(const sign of [-1,1]){
         const {drive}=rig(speed,speed<9?'D2':'D3',vehicleId,yaw);
         const c=inputs({KeyW:true,[sign===1?'KeyA':'KeyD']:true});
         const p=drive(1,c);
         assert.ok(sign*(p.yaw-yaw)>(speed===12?.72:1.02),vehicleId+' speed '+speed+' yaw '+p.yaw);
         // The car can advance and rotate, but cannot teleport sideways.
         assert.ok(Math.hypot(p.x,p.z)<=speed+7);
         assert.ok(p.speed>0&&p.speed<speed+1,vehicleId+' sustained turn eases speed');
       }
     }
   }
 }
});
test('analogue partial steer no longer duplicates full-steer yaw at road speed',()=>{
 for(const speed of [10,12,15]){
   const gear=speed===15?'D4':'D3';
   const a=rig(speed,gear).drive(1,{gas:speed/17,steer:.5});
   const b=rig(speed,gear).drive(1,{gas:speed/17,steer:1});
   assert.ok(a.yaw>.3&&b.yaw>a.yaw+.075,'gas and turn magnitude must be independent at '+speed);
 }
});
test('parked steering turns the wheels only; reverse and coasting still have usable steering',()=>{
 const parked=rig(0,'N'),p=parked.drive(.5,{gas:0,steer:1});
 assert.equal(p.yaw,0);assert.equal(p.x,0);assert.equal(p.z,0);
 assert.equal(p.steering,1);
 for(const dir of [-1,1]){
   const reversing=rig(-5,'R').drive(1,{gas:-1,steer:dir});
   assert.ok(dir*reversing.yaw< -1.4&&reversing.speed<0);
   const coast=rig(12,'D3').drive(1,{gas:0,steer:dir});
   assert.ok(dir*coast.yaw>.95&&coast.speed>9);
 }
});

test('released mobile stick cannot drive with stale axes; modal input brakes immediately',()=>{
 const stale=inputs({}, {x:-.7,y:-.7},true,false,false,false);
 assert.equal(stale.gas,0);assert.equal(stale.steer,0);
 const blocked=inputs({}, {x:-.7,y:-.7},true,false,false,true,false);
 assert.equal(blocked.gas,0);assert.equal(blocked.steer,0);assert.equal(blocked.brake,true);
});
