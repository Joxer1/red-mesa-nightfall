import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const moduleUrl=new URL('../son-cikis/checkout-scanner.js',import.meta.url);
const {checkoutScannerOwner,mayUseCheckoutScanner,barcodeDisplay,scannerTriggerContact,scannerFingerRings,sampleCheckoutScan,SCANNER_TRIGGER_TRAVEL,SCANNER_LCD,paintBarcode}=await import(moduleUrl);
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


test('LCD uses the most recent accepted scan and the authoritative order total',()=>{
  const scanItems=[{barcode:'RM-0001',label:'Çikolata',price:12.5,scanned:true},{barcode:'RM-0002',price:27,scanned:true},{barcode:'RM-0003',price:1,scanned:false}];
  assert.deepEqual(barcodeDisplay({scanItems,scannerLastIndex:0,scannedTotal:39.5}),{code:'RM-0001',label:'Çikolata',price:12.5,total:39.5,count:2,items:3,last:true});
  assert.equal(barcodeDisplay({scanItems,scannerLastIndex:2,scannedTotal:39.5}).code,'RM-0002');
  assert.deepEqual(barcodeDisplay({scanItems:[{barcode:'rm-55?',price:6.5}],scannedTotal:0}),{code:'RM-55',label:'',price:6.5,total:0,count:0,items:1,last:false});
});
test('index pad is on the same trigger and only index fingers travel during the squeeze',()=>{
  assert.ok(Math.abs(scannerTriggerContact(1)[2]-scannerTriggerContact(0)[2]-SCANNER_TRIGGER_TRAVEL)<1e-10);
  for(const pressure of [0,.6,1]){
    const contact=scannerTriggerContact(pressure),pad=scannerFingerRings(0,pressure).at(-1);
    assert.ok(Math.hypot(pad[0]-contact[0],pad[1]-contact[1],pad[2]-contact[2])<.007);
  }
  for(const finger of [1,2,3])assert.deepEqual(scannerFingerRings(finger,0),scannerFingerRings(finger,1));
  assert.equal(sampleCheckoutScan(0).press,0);
  assert.equal(sampleCheckoutScan(.4).press,1);
  assert.equal(sampleCheckoutScan(.99).press,0);
});
test('pink fan shares scanner wrist pose and uses no dynamic point lights',()=>{
  const source=readFileSync(moduleUrl,'utf8');
  assert.match(source,/Pink scanner fan/);
  assert.doesNotMatch(source,/new THREE\.(?:Point|Spot)Light/);
  assert.match(page,/scannerLastIndex=Number\.isInteger\(orderData\.scannerLastIndex\)/);
  assert.match(page,/applyRemoteCheckoutScannerPose\(remote\)/);
});

test('handheld LCD keeps big Turkish product and price at top, preserving real status / barcode / total',()=>{
  const lines=[],context={setTransform(){},fillRect(){},measureText(s){return {width:s.length*33};},
    fillText(s,x,y){lines.push({text:s,x,y,font:this.font});}};
  const texture={};
  const order={scannerLastIndex:0,scannedTotal:120.5,scanItems:[
    {label:'Özel soğuk kahve',price:85.5,barcode:'RM-6215',scanned:true}]};
  paintBarcode({context,texture},barcodeDisplay(order));
  assert.ok(SCANNER_LCD.width>.19&&SCANNER_LCD.height>.11);
  assert.equal(texture.needsUpdate,true);
  assert.ok(lines.some(x=>x.text==='OKUTULDU'));
  assert.equal(lines.filter(x=>x.text==='Özel soğuk'||x.text==='kahve').length,2);
  assert.ok(lines.some(x=>x.text==='85,50 ₺'&&x.font.includes('68px')&&x.y<231));
  assert.ok(lines.some(x=>x.text==='120,50 ₺'&&x.y>231));
  assert.ok(lines.some(x=>x.text==='RM-6215'));
  lines.length=0;
  paintBarcode({context,texture},barcodeDisplay({scanItems:[{label:'Çikolata',price:25,barcode:'RM-0001',scanned:false}]}));
  assert.ok(lines.some(x=>x.text==='HAZIR'));
  assert.ok(!lines.some(x=>x.text==='OKUTULDU'));
});

test('scanner-only palm overlaps forearm and its trigger morph leaves the palm and other digits fixed',async()=>{
  const {firstPersonHandData}=await import('../son-cikis/first-person-hand.mjs');
  const atRest=firstPersonHandData('right','scanner'),atClick=firstPersonHandData('right','scanner',1);
  assert.deepEqual(atRest.index,atClick.index);
  assert.deepEqual(atRest.paths[0],atClick.paths[0]);
  assert.ok(atRest.paths[0][0][2]>.06);
  assert.deepEqual(atRest.paths.slice(2),atClick.paths.slice(2));
  const changed=atRest.position.flatMap((v,i)=>Math.abs(v-atClick.position[i])>.000001?[i/3|0]:[]);
  assert.ok(changed.length>10);
  assert.ok(changed.every(i=>i>=86&&i<136));
});
