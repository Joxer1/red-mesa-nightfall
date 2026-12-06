import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
const src=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const code=src.match(/^function nearestStockCrate\([\s\S]*?^}/m)[0];
test('ground carton pickup includes an empty nearby carton, but ignores detached ones',()=>{
  const entry=(x,attached,len)=>({items:Array(len),root:{parent:attached,
    getWorldPosition:point=>{point.x=x;point.z=0;}}});
  const empty=entry(.85,true,0),full=entry(1.5,true,6),stale=entry(.3,false,0);
  const pick=runInNewContext('('+code+')',{THREE:{Vector3:class{}},marketPalletContents:()=>[],marketPalletIndex:()=>-1,
    playerBody:{position:{x:0,z:0}},stockSupplyCrates:[stale,full,empty]});
  assert.equal(pick()?.crate,empty);
  assert.equal(pick(.75),null);
});

function production(name){
  const match=src.match(new RegExp('^function '+name+'\\([\\s\\S]*?^}','m'));
  assert.ok(match,name);
  return match[0];
}
test('the host only grants one player the same ground carton',()=>{
  const entry={id:'A',root:{parent:true}},stockSupplyCrates=[entry],groundCartonGrants=new Map(),out=[];
  const players=new Map(['one','two'].map(id=>[id,{activity:'standing',target:{x:0,z:0}}]));
  const grant=runInNewContext('('+production('handleGroundCartonRequest')+')',{
    stockSupplyCrates,groundCartonGrants,truckCargoGrants:new Map(),forecourt:null,marketPalletIndex:()=>-1,
    online:{remotePlayers:players,connections:new Map([['one','one'],['two','two']])},
    validCartonId:id=>typeof id==='string',groundStockCrateId:crate=>crate.id,
    describeGroundCarton:()=>({id:'A',kind:'product-box',position:{x:1,z:1}}),
    consumeSharedStockCrate:()=>Boolean(stockSupplyCrates.pop()),
    sendConnection:(peer,message)=>out.push([peer,message])
  });
  grant('one',{token:1,id:'A'});
  grant('two',{token:1,id:'A'});
  grant('one',{token:1,id:'A'});
  assert.equal(out.length,2);
  assert.equal(out[0][1].data.id,'A');
  assert.equal(out[1][1].data,null);
  assert.equal(groundCartonGrants.get('one').token,1);
  assert.equal(groundCartonGrants.has('two'),false);
});

test('old world snapshots cannot recreate a carton held by either player',()=>{
  let originalRemoved=0;
  const ground={id:'other',kind:'product-box',root:{parent:true}};
  const stale={id:'remote',kind:'product-box',root:{parent:{remove:()=>originalRemoved++},userData:{}}};
  const stockSupplyCrates=[stale],shiftState={},created=[];
  const sync=runInNewContext('('+production('syncSharedStockCrates')+')',{
    stockSupplyCrates,shiftState,stockSupplyMeshes:[],collisionBoxes:[],
    playerRig:{carriedCrateData:{id:'local'}},
    online:{remotePlayers:new Map([['friend',{carryingCrate:true,carriedCrateId:'remote'}]])},
    groundStockCrateId:crate=>crate?.id,
    consumeSharedStockCrate:()=>{stale.root.parent.remove();stockSupplyCrates.shift();},
    createSharedStockCrateFromData:data=>{created.push(data.id);return ground;}
  });
  sync([{id:'local'},{id:'remote'},{id:'other'}]);
  assert.deepEqual(created,['other']);
  assert.deepEqual(stockSupplyCrates,[ground]);
  assert.equal(originalRemoved,1);
  assert.equal(shiftState.boxCount,1);
});

test('remote discard reuses the held carton, follows the real bin arc, and disposes once',()=>{
  class Vec {
    constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}
    clone(){return new Vec(this.x,this.y,this.z);}
    lerpVectors(a,b,t){
      this.x=a.x+(b.x-a.x)*t;this.y=a.y+(b.y-a.y)*t;this.z=a.z+(b.z-a.z)*t;
      return this;
    }
  }
  const held={userData:{cartonId:'test'},position:new Vec(),scale:{setScalar(){}},rotation:{set(){}}};
  const removed=[],trashTosses=[];
  const trashPoints=[{id:'bin-one',position:new Vec(8,0,3)}];
  const root={add(object){object.parent=this;},worldToLocal:p=>p};
  const {receive,tick}=runInNewContext(production('acceptRemoteTrashToss')+'\n'+production('updateTrashTosses')+
    '\n({receive:acceptRemoteTrashToss,tick:updateTrashTosses})',{
    THREE:{Vector3:Vec},validCartonId:id=>typeof id==='string',isStoreProduct:()=>true,
    trashPoints,worldMapRoot:root,trashTosses,createOpenStockCarton:()=>assert.fail('must reuse current visual'),
    disposeRemoteHeldItem:obj=>removed.push(obj)
  });
  const remote={carryCrateVisual:held};
  const packet={token:3,trashToss:{id:'test',kind:'product-can',binId:'bin-one',yaw:0,start:{x:7,y:1,z:3}}};
  assert.equal(receive(remote,{...packet,trashToss:{...packet.trashToss,binId:'nonexistent'}},0),null);
  assert.equal(receive(remote,{...packet,trashToss:{...packet.trashToss,start:{x:99,y:2,z:3}}},0),null);
  assert.deepEqual(receive(remote,packet,0),new Vec(8,.62,3));
  assert.equal(remote.carryCrateVisual,null);
  assert.equal(remote.visualTrashCartonId,'test');
  assert.equal(held.parent,root);
  assert.equal(receive(remote,packet,.2),null);
  assert.equal(trashTosses.length,1);
  tick(.24);
  assert.equal(held.position.x,7.5);
  assert.ok(held.position.y>1.2);
  tick(.24);
  assert.deepEqual(removed,[held]);
  assert.equal(trashTosses.length,0);
});
