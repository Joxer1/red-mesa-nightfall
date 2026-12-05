import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const moduleUrl=new URL('../son-cikis/checkout-scanner.js',import.meta.url);
const {checkoutScannerOwner,mayUseCheckoutScanner}=await import('data:text/javascript;base64,'+readFileSync(moduleUrl).toString('base64'));
const root=new URL('../son-cikis/',import.meta.url);
const page=readFileSync(new URL('index.html',root),'utf8');

test('only cashier has scanner; POS grant overrides old ownership and solo works',()=>{
  const order={cashierId:'guest'};
  const can=(peerId,actorId,cashierLock,active=true)=>mayUseCheckoutScanner({active,peerId,actorId,order,cashierLock});
  assert.equal(can('host','guest',null),true);
  assert.equal(can('host','host',null),false);
  assert.equal(can('guest','guest','host'),false);
  assert.equal(can('guest','host','host'),true);
  order.cashierId='host';
  assert.equal(checkoutScannerOwner(order,null),'host');
  assert.equal(can('guest','host',null,false),false);
  assert.equal(can(undefined,undefined,null),true);
});

test('one beep per new successful local scan; remote replay only updates shared order',()=>{
  const start=page.indexOf('function scanCheckoutProduct('),end=page.indexOf('function createPhysicalCheckoutTerminal',start);
  let allowed='guest',beeps=0,animation=0,forward=0;
  const items=[{label:'Water',mesh:{parent:{}},price:1},{label:'Milk',mesh:{parent:{}},price:2}];
  const shiftState={order:{scanItems:items}};
  const run=runInNewContext('('+page.slice(start,end).trim()+')',{shiftState,
    online:{peer:{id:'guest'}},canUseCheckoutScanner:id=>id===allowed,
    putScannedProductIntoBag:()=>true,markPlayerNetworkAction:()=>animation++,isOnlineGuest:()=>true,
    sendSharedAction:()=>forward++,playGameSound:s=>{assert.equal(s,'scan');beeps++;},
    checkoutTerminal3D:null,updateCheckoutTerminal(){},updateShiftHud(){},performance:{now:()=>100},
    firstPersonHands:{},formatCash:String,interactionToastText:'',interactionToastUntil:0,
  });
  assert.equal(run(items[0]),true);
  assert.equal(run(items[0]),false);
  assert.equal(run(items[1],'other',true),false);
  allowed='host';
  assert.equal(run(items[1],'host',true),true);
  assert.deepEqual([beeps,animation,forward,shiftState.order.scannedTotal],[1,1,1,3]);
});

test('original WAV is short standard PCM with audible generated samples',()=>{
  const sound=readFileSync(new URL('assets/sfx/cc0/checkout_scanner.wav',root));
  assert.equal(sound.toString('ascii',0,4),'RIFF');
  assert.equal(sound.readUInt16LE(20),1);
  assert.equal(sound.readUInt16LE(22),1);
  assert.equal(sound.readUInt32LE(40)/2/sound.readUInt32LE(24),.08);
  assert.ok(sound.some((byte,i)=>i>44 && byte>100));
});
