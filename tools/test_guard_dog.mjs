import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GUARD_DOG_COST,createGuardDogState,buyGuardDog,commandGuardDog,stepGuardDog,
  releaseGuardDogFollower,snapshotGuardDog} from '../son-cikis/guard-dog.mjs';

const home={x:0,z:0,yaw:1.1},near={x:.4,z:0},exit={x:0,z:.9};
test('guard dog costs 4000, spawns once and never double debits',()=>{
  const dog=createGuardDogState(home);
  assert.equal(GUARD_DOG_COST,4000);
  assert.deepEqual(buyGuardDog(dog,3999,home),{status:'funds',cash:3999});
  assert.equal(snapshotGuardDog(dog),null);
  assert.deepEqual(buyGuardDog(dog,4800,home),{status:'bought',cash:800});
  assert.deepEqual(buyGuardDog(dog,4800,home),{status:'owned',cash:4800});
  assert.deepEqual(snapshotGuardDog(dog),{owned:true,command:'guard',leader:null,mode:'idle',...home,y:0,timer:0});
});
test('pet and follow require proximity; losing follower returns dog to guard',()=>{
  const dog=createGuardDogState(home);
  buyGuardDog(dog,5000,home);
  assert.equal(commandGuardDog(dog,'follow','guest',{x:9,z:0}),'far');
  assert.equal(commandGuardDog(dog,'pet','host',near),'pet');
  assert.equal(dog.mode,'pet');
  assert.equal(commandGuardDog(dog,'follow','guest',near),'follow');
  for(let i=0;i<120;i++)stepGuardDog(dog,{dt:.025,home,leader:{x:4,z:0},exit});
  assert.ok(dog.x>=2.54&&dog.x<=2.56);
  assert.equal(dog.leader,'guest');
  releaseGuardDogFollower(dog,'guest');
  for(let i=0;i<120;i++)stepGuardDog(dog,{dt:.025,home,leader:null,exit});
  assert.ok(Math.abs(dog.x)<=.161);
  assert.equal(dog.command,'guard');
});
test('only a thief with the stolen item at the exit starts an interception',()=>{
  const dog=createGuardDogState(home);
  buyGuardDog(dog,5000,home);
  assert.equal(stepGuardDog(dog,{dt:.025,home,exit,target:{x:.8,z:1,stolen:false,serial:5}}),null);
  assert.equal(dog.mode,'idle');
  assert.equal(stepGuardDog(dog,{dt:.025,home,exit,target:{x:0,z:-3,stolen:true,serial:5}}),null);
  assert.equal(dog.mode,'idle');
  const out=[];
  for(let i=0;i<75;i++){
    const result=stepGuardDog(dog,{dt:.025,home,exit,target:{x:.5,z:1,stolen:out.length===0,serial:5}});
    if(result)out.push(result);
  }
  assert.deepEqual(out,[{serial:5}]);
});
test('blocked contact cannot emit a knockout and aborting theft cancels the pounce',()=>{
  const dog=createGuardDogState(home);
  buyGuardDog(dog,5000,home);
  const target={x:0,z:1.3,stolen:true,serial:3};
  for(let i=0;i<35;i++)assert.equal(stepGuardDog(dog,{dt:.025,home,exit,target,clearLine:()=>false}),null);
  assert.equal(dog.mode,'chase');
  stepGuardDog(dog,{dt:.025,home,exit,target});
  assert.equal(dog.mode,'pounce');
  assert.equal(stepGuardDog(dog,{dt:.05,home,exit,target:null}),null);
  assert.equal(dog.mode,'idle');
});
