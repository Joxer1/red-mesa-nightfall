import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GUARD_DOG_COST,GUARD_DOG_PET_SECONDS,guardDogClip,createGuardDogState,buyGuardDog,commandGuardDog,stepGuardDog,
  releaseGuardDogFollower,snapshotGuardDog} from '../son-cikis/guard-dog.mjs';

const home={x:0,z:0,yaw:1.1},near={x:.4,z:0},exit={x:0,z:.9};
test('guard dog costs 4000, spawns once and never double debits',()=>{
  const dog=createGuardDogState(home);
  assert.equal(GUARD_DOG_COST,4000);
  assert.deepEqual(buyGuardDog(dog,3999,home),{status:'funds',cash:3999});
  assert.equal(snapshotGuardDog(dog),null);
  assert.deepEqual(buyGuardDog(dog,4800,home),{status:'bought',cash:800});
  assert.deepEqual(buyGuardDog(dog,4800,home),{status:'owned',cash:4800});
  assert.deepEqual(snapshotGuardDog(dog),{owned:true,command:'guard',leader:null,mode:'idle',...home,y:0,timer:0,petter:null,petSerial:0,barkSerial:0,barkTime:.85});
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


test('pet has a nearby actor identity, is not restarted by spam, and clears when it ends',()=>{
  const dog=createGuardDogState(home);
  buyGuardDog(dog,5000,home);
  assert.equal(commandGuardDog(dog,'pet','guest',{x:1.6,z:0}),'far');
  assert.equal(commandGuardDog(dog,'pet','guest',near),'pet');
  assert.equal(commandGuardDog(dog,'pet','host',near),'busy');
  assert.equal(snapshotGuardDog(dog).petter,'guest');
  assert.equal(snapshotGuardDog(dog).petSerial,1);
  for(let i=0;i<Math.floor(GUARD_DOG_PET_SECONDS/.025)-1;i++)stepGuardDog(dog,{dt:.025,home,exit});
  assert.equal(dog.mode,'pet');
  stepGuardDog(dog,{dt:.06,home,exit});
  assert.equal(dog.mode,'idle');
  assert.equal(snapshotGuardDog(dog).petter,null);
});

test('recognition requires clear sight, fires once per approach, and is rate limited for a crowd',()=>{
  const dog=createGuardDogState(home);
  buyGuardDog(dog,5000,home);
  const host={id:'host',x:2,z:0},guest={id:'guest',x:1.3,z:.4};
  const advance=(steps,visiblePlayers,clearLine)=>{
    for(let i=0;i<steps;i++)stepGuardDog(dog,{dt:.08,home,exit,visiblePlayers,clearLine});
  };
  advance(10,[host],()=>false);
  assert.equal(dog.barkSerial,0);
  advance(1,[host],()=>true);
  assert.equal(snapshotGuardDog(dog).barkSerial,1);
  assert.equal(guardDogClip(dog).name,'Bark');
  advance(180,[host,guest],()=>true);
  assert.equal(dog.barkSerial,1);
  advance(1,[],()=>true);
  advance(1,[guest],()=>true);
  assert.equal(dog.barkSerial,2);
});

test('redistributable shepherd GLB has a lightweight skin, all authored moves and real tongue geometry',()=>{
  const raw=readFileSync(new URL('../son-cikis/assets/dog/guard-dog.glb',import.meta.url));
  assert.equal(raw.toString('ascii',0,4),'glTF');
  assert.ok(raw.length<1_200_000);
  const document=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
  assert.match(document.asset.copyright,/vinish.dev.*CC BY 4.0/);
  assert.ok(document.skins[0].joints.length>=25);
  assert.ok(document.materials.some(m=>m.name==='Tongue'));
  const names=document.animations.map(a=>a.name);
  assert.deepEqual(names,['Idle','Walk','Trot','Run','Sit','Bark']);
  const tris=document.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+document.accessors[p.indices].count/3,0);
  assert.ok(tris>=8500&&tris<=12000);
  for(const mode of ['idle','walk','chase','pounce','pet'])assert.ok(names.includes(guardDogClip({mode,barkTime:1}).name));
  const bark=readFileSync(new URL('../son-cikis/assets/dog/recognition-bark.mp3',import.meta.url));
  assert.ok(bark.length>1000&&bark.length<20000);
});

test('guard return can first walk away from home to clear a U, then settles',()=>{
  const dog=createGuardDogState(home);buyGuardDog(dog,4000,home);
  dog.x=3;
  const blocked=(x,z)=>x>1.6&&x<4&&(x<2&&Math.abs(z)<1.8||Math.abs(z)>1.45&&Math.abs(z)<1.8);
  commandGuardDog(dog,'guard','host',dog);
  let peak=0;
  for(let i=0;i<380;i++){
    const {x,z}=dog;
    stepGuardDog(dog,{dt:1/30,home,blocked});
    assert(!blocked(dog.x,dog.z));
    assert(Math.hypot(dog.x-x,dog.z-z)<.115);
    peak=Math.max(dog.x,peak);
  }
  assert(peak>=4);assert(Math.hypot(dog.x,dog.z)<=.163);
  assert.equal(dog.mode,'idle');assert.equal(dog.yaw,home.yaw);
});
