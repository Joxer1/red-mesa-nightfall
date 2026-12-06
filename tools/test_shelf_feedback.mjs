import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {marketFixtureAction} from '../son-cikis/market-fixture-placement.mjs';
import {createShelfFeedback,readShelfFeedback,shelfFeedbackEvent,shelfFeedbackLevel} from '../son-cikis/shelf-feedback.mjs';

const geometry={size:{halfX:.75,halfZ:.38},regions:[{minX:-4,maxX:4,minZ:-4,maxZ:4}],idPool:['shelf-a']};
const action=(layout,opts)=>marketFixtureAction(layout,{cash:200,actor:{x:0,z:1.5},canEdit:true,...opts},geometry);

test('distinct feedback follows approved physical fixtures only; failed stock/placement and same pose stay quiet',()=>{
  const original={available:1,poses:{},installed:[]};
  const denied=action(original,{action:'install',pose:{x:20,z:0,turn:0}});
  assert.notEqual(denied.code,'install');
  assert.equal(shelfFeedbackEvent('install','sf-room-1',original,denied.layout,'shelf-a',.15),null);
  const installed=action(original,{action:'install',pose:{x:.23,z:0,turn:3}});
  assert.equal(installed.code,'install');
  const placed=shelfFeedbackEvent('install','sf-room-2',original,installed.layout,installed.id,.15);
  assert.deepEqual(placed,{kind:'install',id:'sf-room-2',x:.2,y:.15,z:0,turn:3});
  assert.equal(shelfFeedbackEvent('move','sf-room-3',installed.layout,installed.layout,'shelf-a',.15),null);
  const refused=action(installed.layout,{action:'remove',id:'shelf-a',isBusy:()=>true});
  assert.equal(refused.code,'in-use');
  assert.equal(shelfFeedbackEvent('remove','sf-room-4',installed.layout,refused.layout,'shelf-a',.15),null);
  const removed=action(installed.layout,{action:'remove',id:'shelf-a'});
  assert.equal(removed.code,'remove');
  assert.deepEqual(shelfFeedbackEvent('remove','sf-room-5',installed.layout,removed.layout,'shelf-a',.15),
    {...placed,id:'sf-room-5',kind:'remove'});
  assert.equal(shelfFeedbackEvent('sell','sf-room-6',removed.layout,{},'shelf-a',.15),null);
});
const vector=()=>({set(x,y,z){Object.assign(this,{x,y,z});}});
const coordinates=({x,y,z})=>[x,y,z];
class Group{
  constructor(){this.children=[];this.position=vector();this.scale=vector();this.rotation={};}
  add(child){this.children.push(child);child.parent=this;}
  removeFromParent(){this.parent.children=this.parent.children.filter(o=>o!==this);}
}
class Mesh extends Group{constructor(g,m){super();this.material=m;}}
class BasicMaterial{constructor(opts){Object.assign(this,opts);}dispose(){this.disposed=true;}}
class Geometry{rotateX(){return this;}}
const THREE={Group,Mesh,MeshBasicMaterial:BasicMaterial,RingGeometry:Geometry,BoxGeometry:Geometry,DoubleSide:2};
function audio(){
  const tones=[],am={setValueAtTime(v){this.first=v;},exponentialRampToValueAtTime(v){this.last=v;}};
  const pipe={connect(){},disconnect(){}};
  const ctx={state:'running',currentTime:1,destination:{},createGain:()=>({...pipe,gain:{...am}}),
    createStereoPanner:()=>({...pipe,pan:{}}),createOscillator(){
      const node={...pipe,frequency:{...am},start(){tones.push(this);},stop(){}};return node;
    }};
  return {ctx,tones};
}
const cue=(kind,id)=>({kind,id:'sf-room-'+id,x:1,y:.15,z:-1,turn:1});
test('host and nearby observer see the same animated effect; stale duplicates, distance, and mute availability are bounded',()=>{
  const h=new Group(),g=new Group(),pa=audio(),pb=audio();
  let listener={x:1,z:-1};
  const host=createShelfFeedback({THREE,root:h,getAudio:()=>pa.ctx,getListener:()=>listener,getYaw:()=>0});
  const guest=createShelfFeedback({THREE,root:g,getAudio:()=>pb.ctx,getListener:()=>listener,getYaw:()=>0,compact:true});
  const install=cue('install',1),remove=cue('remove',2);
  assert.equal(shelfFeedbackLevel(install,listener),1);
  assert(shelfFeedbackLevel(install,{x:6,z:-1})<1);
  assert(host.receive(install,300));assert(guest.receive(install,600));
  assert(!guest.receive(install,601));
  host.tick(500);guest.tick(800);
  assert.deepEqual(coordinates(h.children[0].position),coordinates(g.children[0].position));
  assert.deepEqual(coordinates(h.children[0].children[0].scale),coordinates(g.children[0].children[0].scale));
  assert(h.children[0].children.length>g.children[0].children.length);
  assert.equal(pa.tones.length,2);assert.equal(pb.tones.length,2);
  assert(guest.receive(remove,810));
  assert.notEqual(g.children[0].children[0].material.color,g.children[1].children[0].material.color);
  assert.deepEqual(pb.tones.map(t=>t.frequency.last),[42,126,180,226]);
  const a=g.children[1];guest.tick(1010);assert(a.children[0].position.y>.04);
  guest.tick(1840);assert.equal(g.children.length,0);assert(a.children[0].material.disposed);
  pb.ctx.state='suspended';assert(guest.receive(cue('install',3),2000));assert.equal(pb.tones.length,4);
  listener={x:80,z:90};assert(!guest.receive(cue('remove',4),2010));assert.equal(g.children.length,1);
  guest.reset();assert.equal(g.children.length,0);
});
test('bad payloads are rejected and the effects pool cannot grow without bound',()=>{
  const root=new Group();
  const fx=createShelfFeedback({THREE,root,getListener:()=>({x:0,z:0})});
  for(const bad of [{...cue('remove',1),x:NaN},{...cue('remove',1),turn:8},{...cue('flash',1)},{...cue('move',1),id:'hello'}])
    assert.equal(readShelfFeedback(bad),null);
  for(let i=0;i<12;i++)assert(fx.receive(cue('move',i),100+i));
  assert.equal(root.children.length,4);
  fx.tick(1000);
  assert.equal(root.children.length,0);
});

test('the actual shelf request and guest-message entry points issue one event per authorized action',()=>{
  const html=readFileSync(process.env.SHELF_INDEX_OVERRIDE||
    new URL('../son-cikis/index.html',import.meta.url),'utf8');
  const extract=(a,b)=>{
    const from=html.indexOf(a),to=html.indexOf(b,from+1);
    assert(from>=0&&to>from,a);
    return html.slice(from,to);
  };
  const shopAction=extract('function shopShelfAction(', 'function canManageShopShelf(');
  const guestHandler=extract('function handleGuestMessage(', 'function connectAsGuest(');
  const packets=[],local=[],requests=[],feedback=[],results=[];
  let guest=false;
  const context={
    shopShelfLayout:{installed:[],available:1,poses:{}},shiftState:{cash:200},
    shopShelfSlots:new Map([['shelf-a',{y:.22}]]),marketFixtureAction,shelfFeedbackEvent,
    shelfFeedbackSession:'testround',shelfFeedbackSequence:0,shelfFeedback:{receive:e=>local.push(e)},
    marketShelfGeometry:()=>geometry,canManageShopShelf:()=>true,marketCleanupRemaining:()=>0,
    staffFirstStockReserve:()=>0,shopShelfUsageLocked:()=>false,stolenItem:null,forecourt:null,
    online:{isHost:true,ready:true,remotePlayers:new Map([['peer',{activity:'standing',target:{x:0,z:1.5}}]])},
    playerBody:{position:{x:0,z:1.5}},updateShiftHud(){},updateStaffStockMonitor(){},
    sendToAllGuests:m=>packets.push(m),syncShopShelfLayout(next){context.shopShelfLayout=next;},
    SHOP_SHELF_MESSAGES:{},interactionToastText:'',interactionToastUntil:0,performance,
    closeMarketShelfPreview:()=>feedback.push('closed'),
    isOnlineGuest:()=>guest,sendOnlineState(){},sendSharedAction:(...args)=>(requests.push(args),true),
    showStaffSupplyNotice(){},gameActive:true
  };
  runInNewContext(shopAction,context);
  context.requestShopShelfAction('install','',{x:0,z:0,turn:0});
  assert.equal(local.length,1);assert.equal(packets.length,1);
  assert.equal(packets[0].type,'shop-shelf-feedback');assert.equal(local[0].kind,'install');
  assert.equal(feedback.at(-1),'closed');
  guest=true;
  context.requestShopShelfAction('remove','shelf-a');
  assert.equal(requests.length,1);assert.equal(requests[0][0],'shop-shelf');assert.equal(local.length,1);
  assert.equal(context.shopShelfAction('remove','shelf-a','peer'),'remove');
  assert.equal(local.length,2);assert.equal(packets.length,2);
  assert.equal(local[1].kind,'remove');assert.equal(local[1].y,.22);
  assert.equal(context.shopShelfAction('remove','shelf-a','peer'),'empty-slot');
  assert.equal(local.length,2);assert.equal(packets.length,2);
  const handler=runInNewContext(guestHandler+'\nhandleGuestMessage',{
    gameActive:true,online:{ready:true,isHost:false},shelfFeedback:{receive:e=>results.push(e)}
  });
  handler(packets[0]);handler(packets[1]);
  assert.deepEqual(results.map(e=>e.kind),['install','remove']);
});
