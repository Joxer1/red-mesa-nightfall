import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {mobileAimHorizontal,mobileActionText,marketDoorAim} from '../son-cikis/mobile-context.mjs';
const read=(s)=>readFileSync(new URL('../'+s,import.meta.url),'utf8');
test('mobile context only advertises reachable and forward targets',()=>{
 const pos={x:0,z:0},door={x:0,z:-2};
 assert(mobileAimHorizontal(pos,door,0,2.6));
 assert(!mobileAimHorizontal(pos,door,Math.PI,2.6));
 assert(!mobileAimHorizontal(pos,door,0,1));
 assert(mobileAimHorizontal(pos,{x:1,z:0},-Math.PI/2,2.6));
 assert(!mobileAimHorizontal(pos,{x:1,z:0},0,2.6));
 assert(!mobileAimHorizontal(pos,{x:0,z:Infinity},0,2.6));
});
test('context labels remove keyboard hints, preserving Turkish spelling',()=>{
 assert.equal(mobileActionText('[ E ] KAPIYI AÇ'),'Kapıyı aç');
 assert.equal(mobileActionText('[ KULLAN ] TELEFONU AÇ'),'Telefonu aç');
 assert.equal(mobileActionText('KULLAN · YAKIT DOLDUR'),'Yakıt doldur');
 assert.equal(mobileActionText(''),'');
});
test('compass layout leaves its empty touch areas transparent to camera and keeps map and menu access',()=>{
 const css=read('son-cikis/assets/station-scenery/mobile-compass.css'),html=read('son-cikis/index.html');
 assert.match(css,/#mobile-actions\{[^}]*pointer-events:none/);
 assert.match(css,/#mobile-actions>button\{[^}]*pointer-events:auto/);
 assert.match(css,/#mobile-actions>\[hidden\]\{display:none!important;pointer-events:none/);
 assert.match(css,/world-map:not\(\[data-open=true\]\)\{[^}]*left:[^;]+;top:/);
 assert.match(css,/world-map-toggle\{grid-column:1\/-1;grid-row:1;z-index:1;width:100%;height:100%;/);
 assert.match(html,/id="mobile-interact" type="button" hidden/);
 assert.match(html,/const target=mobileContextAction\(\);\s*if\(isTouchDevice\(\)\)\{if\(target\?\.run\)target.run\(\);if\(repeatableInteraction\(target\?\.label\)\)beginHeldMobileAction\(mobileUseButton,event,\x27use\x27\);return;\}/);
 assert.match(html,/updateMobileContextButton\(now\)/);
 assert.match(html,/class="menu-button" type="button" disabled><span>Açık oda kur<small>/);
});

test('aimed market entrance takes precedence over the dog on both desktop and mobile',()=>{
 const pos={x:0,z:0},door={x:0,z:-1.55};
 assert(marketDoorAim(pos,door,0,0));
 assert(!marketDoorAim(pos,door,0,-.65));
 assert(!marketDoorAim(pos,door,Math.PI,0));
 assert(!marketDoorAim(pos,{x:0,z:-3},0,0));
 const html=read('son-cikis/index.html');
 const main=html.slice(html.indexOf('function interactWithWorld()'),html.indexOf('function applyStoreDoorCollision()'));
 assert(main.indexOf('if(aimedMarketDoor()){toggleShopDoor();return;}')>=0);
 assert(main.indexOf('if(aimedMarketDoor()){toggleShopDoor();return;}')<main.indexOf('||useGuardDog()'));
 const mobile=html.slice(html.indexOf('function mobileContextAction('),html.indexOf('function updateMobileContextButton('));
 assert(mobile.indexOf('if(marketDoor)return marketDoorAction();')>=0);
 assert(mobile.indexOf('if(marketDoor)return marketDoorAction();')<mobile.indexOf('useGuardDog'));
});

test('joystick and movement buttons share a safe-area-aware nonoverlapping layout',()=>{
 const css=read('son-cikis/assets/station-scenery/mobile-compass.css'),html=read('son-cikis/index.html');
 assert.match(css,/--move-left:calc\(12px \+ env\(safe-area-inset-left,0px\)\)/);
 assert.match(css,/left:calc\(var\(--move-left\) \+ var\(--move-size\) \+ var\(--move-gap\)\)/);
 assert.match(css,/#mobile-joystick\{left:var\(--move-left\);bottom:var\(--move-bottom\);width:var\(--move-size\);height:var\(--move-size\)/);
 assert.doesNotMatch(css,/#mobile-(?:sprint|crouch)[^{}]*\{left:\d+px/);
 assert.doesNotMatch(html,/id="mobile-more"/);
 assert.match(html,/add\('ANA MENÜ',pauseMobileGame\)/);
 assert.match(html,/add\('OYUNA DÖN'/);
 assert.match(html,/openMobileQuickActions\(\);\s*\}/);
});

test('foot sprint and crouch stay latched after release, driving brake stays momentary',()=>{
 const html=read('son-cikis/index.html');
 const snippet=html.slice(html.indexOf("const sprintButton=document.getElementById('mobile-sprint');"),html.indexOf('function pauseMobileGame('));
 const buttons=new Map();
 const elem=id=>{if(!buttons.has(id))buttons.set(id,{listeners:{},active:false,attrs:{},classList:{toggle(_name,value){buttons.get(id).active=value;}},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,v){this.listeners[k]=v;}});return buttons.get(id);};
 let seat=-1;
 const ctx={document:{getElementById:elem},mobileSprint:false,mobileCrouch:false,sprintPointerId:null,crouchPointerId:null,mobileWorldInputReady:()=>true,redCarSeat:()=>seat,captureMobilePointer(){}};
 runInNewContext(snippet,ctx);
 const press=(id,type='pointerdown')=>elem(id).listeners[type]({pointerId:1,preventDefault(){}});
 const tap=id=>{press(id);press(id,'pointerup');};
 tap('mobile-sprint');assert.equal(ctx.mobileSprint,true);assert.equal(elem('mobile-sprint').attrs['aria-pressed'],'true');
 tap('mobile-sprint');assert.equal(ctx.mobileSprint,false);
 tap('mobile-crouch');assert.equal(ctx.mobileCrouch,true);tap('mobile-sprint');assert.equal(ctx.mobileCrouch,false);assert.equal(ctx.mobileSprint,true);
 tap('mobile-crouch');assert.equal(ctx.mobileSprint,false);assert.equal(ctx.mobileCrouch,true);tap('mobile-crouch');assert.equal(ctx.mobileCrouch,false);
 seat=0;press('mobile-sprint');assert.equal(ctx.mobileSprint,true);press('mobile-sprint','pointerup');assert.equal(ctx.mobileSprint,false);
 press('mobile-sprint');press('mobile-sprint','pointercancel');assert.equal(ctx.mobileSprint,false);
});

test('settings can open directly from quick actions and game can resume from settings',()=>{
 const html=read('son-cikis/index.html'),css=read('son-cikis/assets/station-scenery/mobile-compass.css');
 assert.match(html,/add\('AYARLAR',\(\)=>pauseMobileGame\('settings'\)\)/);
 assert.match(html,/startScreen.dataset.openTab=tab/);
 assert.match(html,/showTab\(requested\|\|/);
 assert.match(html,/id="settings-resume"/);
 assert.match(html,/id="mobile-face-camera" type="button"/);
 assert.match(css,/#mobile-face-camera\{position:fixed;left:calc/);
});

test('compact quick menu preserves labeled actions, focus and a nonmodal top corner footprint',()=>{
 const html=read('son-cikis/index.html'),css=read('son-cikis/assets/station-scenery/compact-ui.css');
 assert.match(html,/aria-controls="shift-panel" aria-expanded="false"/);
 assert.match(html,/shiftPanelElement\.dataset\.mode=mode/);
 assert.match(html,/button\.dataset\.quickAction=action\.label/);
 assert.match(html,/shiftPanelClose\.addEventListener\('click',\(\)=>closeShiftPanel\(\)\)/);
 for(const label of ['AYARLAR','SOHBET','ODA','GÖREVLER','ETKİLEŞİM','KAYITLAR','ANA MENÜ','OYUNA DÖN']){
   assert.ok(html.includes("add('"+label+"'"),label);
   assert.ok(css.includes('data-quick-action="'+label+'"'),label);
 }
 assert.match(css,/#shift-panel\[data-mode=quick\]\{[\s\S]*?width:min\(252px/);
 assert.match(css,/#start\[data-menu-session=paused\] #panel\{[^}]*width:min\(530px/);
});
test('room chat keeps a direct icon, screen reader states, safe message rendering and original bounded history',()=>{
 const css=read('son-cikis/assets/station-scenery/room-chat.css'),js=read('son-cikis/assets/station-scenery/room-chat.mjs');
 assert.match(css,/\.mobile-game #room-chat-widget\{[\s\S]*?left:auto;right:max/);
 assert.match(css,/\.rc-launch\{[\s\S]*?width:44px;height:44px/);
 assert.match(js,/aria-controls="room-chat-panel" aria-expanded="false"/);
 assert.match(js,/badge\.hidden=!unread/);
 assert.match(js,/content\.textContent=clean/);
 assert.match(js,/while\(log\.childElementCount>ROOM_CHAT_HISTORY\)/);
 assert.match(js,/aria-label="Gönder"/);
 assert.match(js,/onLocalStream\(id,stream\)\{onLocalVoiceStream\(id,stream\);\}/);
});

test('room and task dock use compact separate icon controls and one expanded panel',()=>{
 const html=read('son-cikis/index.html'),css=read('son-cikis/assets/station-scenery/hud-settings.css');
 assert.match(css,/#game-hud-dock\{[\s\S]*?flex-direction:row/);
 assert.match(css,/\.hud-dock-toggle\{[\s\S]*?width:44px;height:44px/);
 assert.match(html,/if\(remember&&!collapsed\)\{setNetHudCollapsed\(true\)/);
 assert.match(html,/if\(remember&&!collapsed\)\{setShiftHudCollapsed\(true\)/);
 for(const id of ['net-hud-line','room-code-display','copy-room-code','room-listing-toggle','leave-online','shift-task','shift-cash','shift-day','shift-time','shift-stock','shift-boxes','shift-served','fuel-status'])assert.equal(html.split('id="'+id+'"').length-1,1,id);
});
test('desktop settings have four logical groups, one resume and no duplicate controls',()=>{
 const html=read('son-cikis/index.html'),css=read('son-cikis/assets/station-scenery/hud-settings.css');
 for(const name of ['Görüntü ve hareket','Ses ve atmosfer','Karakter ve yüz','Harita ve kontroller'])assert.ok(html.includes(name),name);
 for(const id of ['settings-resume','mobile-performance-mode','camera-sway-mode','npc-voice-enabled','game-music-volume','menu-control-help'])assert.equal(html.split('id="'+id+'"').length-1,1,id);
 assert.match(html,/settingsMount:document\.getElementById\('settings-navigation-controls'\)/);
 assert.equal(html.split("settings:document.getElementById('settings-avatar-group')").length-1,2);
 assert.match(css,/html:not\(\.mobile-game\) #start \.settings-layout\{display:grid;grid-template-columns:repeat\(2/);
});
test('T shortcut reopens from launcher focus and preserves typed or composing T',()=>{
 const html=read('son-cikis/index.html'),js=read('son-cikis/assets/station-scenery/room-chat.mjs');
 assert.match(js,/event\.code==='KeyT'&&!editing&&!event\.repeat/);
 assert.match(js,/if\(panel\.hidden\)open\(true\);else close\(\)/);
 assert.match(js,/const editing=event\.isComposing\|\|event\.target\?\.closest\?\.\('input,textarea,select,\[contenteditable\]'\)/);
 assert.match(html,/event\.code==='KeyT'&&\(event\.isComposing\|\|event\.altKey/);
 assert.match(html,/if\(roomChat\.isOpen\(\)\)\{controls\.unlock\(\);return;\}/);
});
