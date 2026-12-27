import {test} from 'node:test';
import assert from 'node:assert/strict';
import {redCarOffset,redCarPlayerCollision,redCarExtent,redCarExitPosition,createRedCar} from '../son-cikis/player-car.mjs';
import {redCarBoardSide,redCarDoorPathClear,selectRedCarBoarding,makeRedCarExit,redCarBoardingFrame,RED_CAR_EXIT_MS} from '../son-cikis/assets/station-scenery/red-car-boarding.mjs';

test('non-axis-aligned parking has no phantom collision across all four doors',()=>{
 for(const yaw of [0,Math.PI/8,Math.PI/4,Math.PI/2,1.72,-1.2,Math.PI]){
  for(const site of [{x:0,z:0},{x:30,z:-25},{x:-40,z:18}]){
   const pose={...site,yaw};
   const clear=p=>!redCarPlayerCollision(pose,p,.29);
   for(let seat=0;seat<4;seat++){
    const side=redCarBoardSide(seat),start={...redCarOffset(pose,side*1.65,seat<2?.28:-.54),y:0,yaw:0};
    const seats=[null,null,null,null];seats[seat^2]='other rider';
    const plan=selectRedCarBoarding(pose,start,seats,'rider',1,0,clear);
    assert.equal(plan?.slot,seat);
    const landing=redCarExitPosition(pose,seat,p=>redCarDoorPathClear(pose,seat,p,clear,true),{sameSide:true});
    assert.ok(landing,'outside landing at arbitrary heading must be available');
    assert.ok(clear(landing));
    const move=makeRedCarExit(pose,landing,seat,'rider',2,0);
    const finish=redCarBoardingFrame(move,pose,RED_CAR_EXIT_MS);
    assert.ok(Math.hypot(finish.pose.x-landing.x,finish.pose.z-landing.z)<1e-8);
    const pushed=redCarPlayerCollision(pose,redCarOffset(pose,side*.98,0),.29);
    assert.ok(pushed&&clear(pushed),'the physical car side stays solid');
   }
  }
 }
 const p={x:0,z:0,yaw:Math.PI/4},a=redCarOffset(p,1.4,.28),ext=redCarExtent(p.yaw);
 assert.ok(Math.abs(a.x)<ext.halfX&&Math.abs(a.z)<ext.halfZ,'the old AABB incorrectly rejects this door position');
 assert.equal(redCarPlayerCollision(p,a,.29),null);
});
test('a blocked first landing chooses a nearby real exit, not a teleport through a wall or occupied seat',()=>{
 const pose={x:11,z:25,yaw:0},seat=0,actor='host';
 const blocked=p=>p.x>12.80&&Math.abs(p.z-25.65)<.12;
 const clear=p=>!blocked(p)&&!redCarPlayerCollision(pose,p);
 const landing=redCarExitPosition(pose,seat,p=>redCarDoorPathClear(pose,seat,p,clear,true),{sameSide:true});
 assert.ok(landing&&landing.x>pose.x+1.7&&landing.x<12.81);
 const allBlocked=p=>p.x<pose.x+1.32;
 assert.equal(redCarExitPosition(pose,seat,p=>redCarDoorPathClear(pose,seat,p,allBlocked,true),{sameSide:true}),null);
 const start={...redCarOffset(pose,1.9,.28),y:0,yaw:0};
 assert.equal(selectRedCarBoarding(pose,start,[null,'guest','rear','back'],actor,1,0,p=>p.x<12.5||p.x>12.7),null,'wall between actor and door');
 assert.equal(selectRedCarBoarding(pose,{...start,x:pose.x+5},[null,null,null,null],actor,1,0,()=>true),null,'no remote boarding');
 assert.equal(selectRedCarBoarding(pose,start,['guest',null,'rear',null],actor,1,0,()=>true),null,'no crossing occupied cabin');
 const car=createRedCar(pose);car.activate();
 assert.equal(car.enter(actor,start,0),'ok');
 const result=car.leave(actor,p=>Math.hypot(p.x-landing.x,p.z-landing.z)<.00001);
 assert.deepEqual(result,{status:'ok',position:landing});
 assert.equal(car.seatOf(actor),-1);
});

import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
test('authoritative game handler boards and exits both host and guest away from station, preserves moving lock and ropes in synchronization',()=>{
 const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 const section=(name,next)=>page.slice(page.indexOf('function '+name+'('),page.indexOf('function '+next+'(',page.indexOf('function '+name+'(')));
 const pose={x:28,z:-34,yaw:Math.PI/4},car=createRedCar(pose);
 car.activate();
 const host={...redCarOffset(pose,1.55,.28),y:0},guest={...redCarOffset(pose,-1.55,.28),y:0};
 const conn={peer:'guest'},messages=[],placed=[],statuses=[],moves=new Map();
 const remote={target:guest,targetYaw:0,targetPitch:0};
 const online={isHost:true,remotePlayers:new Map([['guest',remote]]),connections:new Map([['guest',conn]])};
 const globals={forecourt:{redCar:car},redCarId:()=> 'host',playBounds:{minX:-60,maxX:60,minZ:-60,maxZ:60},
  PLAYER_RADIUS:.29,isBlockedAt:(x,z)=>!!redCarPlayerCollision(car.pose,{x,z}),playerBody:{position:host},online,
  redCarBoardFrame:id=>moves.get(id),redCarBoardSerial:0,redCarBoardMoves:moves,performance:{now:()=>100},
  getViewYaw:()=>0,pitchPivot:{rotation:{x:0}},redCarCockpitView:true,footExteriorPreferred:true,resetFlashlight(){},
  redCarExitPosition,makeRedCarExit,selectRedCarBoarding,redCarDoorPathClear,
  redCarSharedSnapshot:()=>car.snapshot(),sendConnection:(c,m)=>messages.push([c,m]),sendToAllGuests:m=>messages.push(['guests',m]),
  placeOutsideRedCar:p=>placed.push(p),showRedCarStatus:s=>statuses.push(s),settleObservedRedCarExit:(i,p)=>placed.push({i,...p})};
 const source=section('redCarExitClear','placeOutsideRedCar')+section('handleRedCarUse','evacuateRedCarForTow')+section('completeRedCarExit','updateRedCarSession')+
 '\n;({use:handleRedCarUse,complete:completeRedCarExit})';
 const {use,complete}=runInNewContext(source,globals);
 use('host',host,true);
 assert.equal(car.seatOf('host'),0);assert.equal(globals.redCarCockpitView,false);assert.ok(moves.get('host'));moves.delete('host');
 use('guest',guest,true,conn);
 assert.equal(car.seatOf('guest'),1);assert.ok(moves.get('guest'));moves.delete('guest');
 car.pose.speed=.5;use('guest',guest,true,conn);
 assert.equal(messages.at(-1)[1].status,'moving');assert.equal(car.seatOf('guest'),1);
 car.pose.speed=0;
 use('guest',guest,true,conn);assert.ok(moves.get('guest')?.exit);
 complete('guest',moves.get('guest'),car);
 assert.equal(car.seatOf('guest'),-1);assert.equal(placed.at(-1).i,'guest');
 use('host',host,true);assert.ok(moves.get('host')?.exit);
 complete('host',moves.get('host'),car);
 assert.equal(car.seatOf('host'),-1);assert.equal(placed.length,2);
 assert.equal(statuses.length,0);
 assert.ok(messages.some(([c,p])=>c===conn&&p.type==='red-car-result'&&p.status==='ok'&&p.position));
});
