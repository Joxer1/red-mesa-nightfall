import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {runInNewContext} from 'node:vm';
const page=fs.readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const match=page.match(/renderer\.domElement\.addEventListener\('pointerdown',(event=>\{[\s\S]+?\n\})\);/);
assert.ok(match,'actual world pointer handler');
function run(overrides={},event={button:0,pointerType:'mouse'}){
 const calls=[],scope={controls:{isLocked:true},checkoutPointerHandled:false,document:{hidden:false},vacuumEquipped:()=>true,
  roomChat:{isOpen:()=>false},npcTalkPanel:{isOpen:()=>false},worldMinimap:{isExpanded:()=>false},
  vehicleDealership:{isOpen:()=>false},comicGas:{active:false},flight:false,canUsePunch:()=>true,
  startPunch:()=>calls.push('use'),torchEquipped:()=>false,torchPointer:()=>calls.push('torch'),
  actionHolds:{press:()=>calls.push('hold')},performance:{now:()=>1000},
  handleCheckoutWorldPointerDown:()=>calls.push('checkout'),...overrides};
 runInNewContext('('+match[1]+')',scope)(event);return calls;
}
test('equipped vacuum uses exactly once for one locked primary mouse press, without retaining repeat hold',()=>assert.deepEqual(run(),['checkout','use']));
test('scanner and locked modal, map, dealer, dark tab, airborne, busy gates cannot trigger vacuum',()=>{
 for(const guard of [
  {checkoutPointerHandled:true},{document:{hidden:true}},{roomChat:{isOpen:()=>true}},
  {npcTalkPanel:{isOpen:()=>true}},{worldMinimap:{isExpanded:()=>true}},
  {vehicleDealership:{isOpen:()=>true}},{comicGas:{active:true}},{flight:true},{canUsePunch:()=>false}
 ]) assert.deepEqual(run(guard),['checkout']);
});
test('unlock click, right click and touch preserve scanner routing without vacuum use',()=>{
 assert.deepEqual(run({controls:{isLocked:false}}),['checkout']);
 assert.deepEqual(run({}, {button:2,pointerType:'mouse'}),['checkout']);
 assert.deepEqual(run({}, {button:0,pointerType:'touch'}),['checkout']);
});
test('stowed vacuum leaves usual torch pointer and hold behavior unchanged',()=>{
 assert.deepEqual(run({vacuumEquipped:()=>false}),['checkout','torch']);
 assert.deepEqual(run({vacuumEquipped:()=>false,torchEquipped:()=>true}),['checkout','hold','torch']);
});
test('existing V/mobile strikes stay intact and toy equipment resets old mouse holds',()=>{
 assert.match(page,/event.code==='KeyV'.+actionHolds.press\('key:KeyV','strike',performance.now\(\)\)\)startPunch/);
 assert.match(page,/beginHeldMobileAction\(mobileStrikeButton,event,'strike'\)\)startPunch/);
 assert.match(page,/function toggleVacuumToy\(\)[\s\S]*?actionHolds.release\('mouse:primary'\)/);
});
