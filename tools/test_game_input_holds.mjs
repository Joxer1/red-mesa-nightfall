import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGameInputHolds,repeatableInteraction} from '../son-cikis/game-input-holds.mjs';
import fs from 'node:fs';
const page=fs.readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
test('three independent fingers, keyboard and mouse release only own action',()=>{
 const h=createGameInputHolds();
 assert.ok(h.press('touch:1','strike',0));assert.ok(h.press('touch:2','use',0));assert.ok(h.press('key:KeyV','strike',0));assert.ok(h.press('mouse:primary','strike',0));
 assert.equal(h.count('strike'),3);
 h.release('touch:1');assert.equal(h.count('strike'),2);assert.ok(h.active('use'));
 h.release('touch:2');assert.ok(!h.active('use'));assert.ok(h.active('strike'));
 h.release('key:KeyV');assert.ok(h.active('strike'));h.release('mouse:primary');assert.equal(h.count(),0);
});
test('repeated use obeys initial delay and cadence while unsafe toggles never repeat',()=>{
 const h=createGameInputHolds();h.press('touch:3','use',100);
 assert.equal(h.due('use',439,340,230),false);assert.equal(h.due('use',440,340,230),true);
 assert.equal(h.due('use',669,340,230),false);assert.equal(h.due('use',670,340,230),true);
 h.clear();assert.equal(h.count(),0);assert.equal(h.due('use',1000,340,230),false);
 for(const label of ['Kapıyı aç','Araca bin','Araca yakıt doldur','Kasayı kullan','Konuş'])assert.equal(repeatableInteraction(label),false);
 for(const label of ['Ürünü okut','Ürünü rafa yerleştir','Koliden ürün al'])assert.equal(repeatableInteraction(label),true);
});
test('actual page cancels native gameplay long press, keeps pointer ownership and cooldown',()=>{
 assert.match(page,/document.addEventListener\('touchstart',suppressGameBrowserLongPress,\{capture:true,passive:false\}\)/);
 assert.match(page,/document.addEventListener\('touchend',suppressGameBrowserLongPress,\{capture:true,passive:false\}\)/);
 assert.match(page,/selection.removeAllRanges\(\)/);
 assert.match(page,/if\(actionHolds.active\('strike'\)&&!comicGas.active&&!flight&&now>=nextPunchAt&&!localPunch&&canUsePunch\(\)\)startPunch\(\)/);
 assert.match(page,/if\(event.code==='KeyV'\)actionHolds.release\('key:KeyV'\)/);
 assert.match(page,/keys\[event.code\] = false/);
});

test('mobile document termination, overlay resets and last-touch release cannot retain stale movement',()=>{
 assert.match(page,/\['pointerup','pointercancel','lostpointercapture'\]\)document\.addEventListener\(name,releaseMobilePointerOnDocument,true\)/);
 assert.match(page,/function releaseMobilePointerOnDocument\(event\)\{[\s\S]*?releaseJoystick\(event\);releaseSprint\(event\);releaseCrouch\(event\)/);
 assert.match(page,/mobileCapturedPointers\.clear\(\)/);
 assert.match(page,/if\(element\.hasPointerCapture\?\.\(id\)\)element\.releasePointerCapture\(id\)/);
 assert.match(page,/if\(serial===mobileTouchSerial\)resetMobileInput\(false\)/);
 assert.match(page,/stickActive=joystickPointerId!==null&&mobileLandscape/);
 assert.match(page,/Boolean\(shiftState\.panelMode\)\|\|worldMinimap\.isExpanded\(\)/);
 assert.match(page,/activateMobileOverlayFromSecondFinger\(event\)/);
 assert.match(page,/if\(clearModes\|\|redCarSeat\(\)===0\)mobileSprint=false/);
 assert.match(page,/if\(clearModes\)mobileCrouch=false/);
});
