import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const functionBlock=(name,next)=>page.slice(page.indexOf('function '+name+'('),page.indexOf('function '+next+'('));
test('controller help is opt-in in settings and informational game overlays cannot intercept input',()=>{
  assert.match(page,/<details id="menu-control-help"[^>]*>\s*<summary>Nasıl kullanılır\?<\/summary>/);
  assert.match(page,/<h3>Araç kontrolleri<\/h3>/);
  assert.doesNotMatch(page,/<div id="hud"|function currentInteractionPrompt\(|\[ C \] KAMERA · \[ X \] CAM/);
  assert.match(page,/#prompt,#red-car-instruments\{[^}]*pointer-events:none/);
  assert.match(page,/#cross,#title\{pointer-events:none\}/);
  assert.match(page,/<div id="prompt" role="status" hidden><\/div>/);
});
test('quiet HUD only shows a small driver readout or timed result and clears over both physical monitors',()=>{
  const prompt={hidden:true,textContent:''}, redCarInstruments={hidden:true,textContent:''};
  const cls=new Set();
  const env={
    prompt,redCarInstruments, gameActive:true, shiftState:{panelMode:null},
    roomChat:{isOpen:()=>false},npcTalkPanel:{isOpen:()=>false},
    posZoomActive:false,staffMonitorZoomActive:false,forecourt:{parked:true,
      redCar:{durability:64,fuel:48.4,tank:82,pose:{speed:10,gear:'D2'}}},
    redCarSeat:()=>env.seat,seat:-1,redCarHudUntil:0,redCarHudText:'',
    marketShelfPlacement:false,stationProgress:{shopOpened:true},isTouchDevice:()=>false,canUsePlayerCarFuel:()=>env.nearOwnPump,nearOwnPump:false,interactionToastUntil:0,interactionToastText:'',document:{documentElement:{classList:{toggle:(k,v)=>v?cls.add(k):cls.delete(k)}}}
  };
  vm.createContext(env);
  vm.runInContext(functionBlock('redCarInstrumentText','showRedCarStatus'),env);
  const render=(t)=>vm.runInContext('updateQuietHud('+t+')',env);
  render(100);
  assert.equal(prompt.hidden,true);
  assert.equal(redCarInstruments.hidden,true);
  env.nearOwnPump=true;render(120);assert.match(prompt.textContent,/ARACINA YAKIT DOLDUR/);
  env.nearOwnPump=false;
  env.seat=0;render(200);
  assert.deepEqual(redCarInstruments,{hidden:false,textContent:'36 km/sa · D2 · 48,4 L · Dayanıklılık %64'});
  assert.equal(prompt.hidden,true);
  env.seat=2;render(300);
  assert.equal(redCarInstruments.hidden,true);
  env.seat=-1;env.interactionToastUntil=550;env.interactionToastText='İşlem tamamlandı.';
  render(350);
  assert.equal(prompt.textContent,'İşlem tamamlandı.');
  for(const key of ['staffMonitorZoomActive','posZoomActive']){
    env[key]=true;render(400);
    assert.equal(prompt.hidden,true);
    assert.equal(cls.has('monitor-open'),true);
    env[key]=false;
  }
  render(600);
  assert.equal(prompt.hidden,true);
  assert.equal(cls.has('monitor-open'),false);
});
test('desktop and touch raycasts dispatch only to the active physical monitor while zoomed',()=>{
  const stock={screen:{}},pos={screen:{}};
  const calls=[];
  const env={gameActive:true,shiftState:{panelMode:null},localPunch:false,forecourt:{driving:false},
    roomChat:{isOpen:()=>false},npcTalkPanel:{isOpen:()=>false},stationHome:null,redCarSeat:()=>-1,
    staffRoomMonitor:stock,checkoutTerminal3D:pos,staffMonitorZoomActive:false,posZoomActive:false,
    checkoutPointerHandled:false,footExteriorActive:false,controls:{isLocked:false}, getStaffMonitorFrontView:()=>!!env.front,front:false,
    setCheckoutRayFromPointer:()=>{},hasActiveCheckoutOrder:()=>false,
    checkoutRaycaster:{intersectObject:o=>env.hits.has(o)?[{distance:1}]:[]},hits:new Set([stock.screen,pos.screen]),
    enterStaffMonitorZoom:()=>calls.push('open stock'),touchStaffStockMonitor:()=>calls.push('stock button'),
    enterPhysicalPosZoom:()=>calls.push('open POS'),touchPhysicalCheckoutScreen:()=>calls.push('POS button')};
  vm.createContext(env);
  vm.runInContext(functionBlock('handleCheckoutWorldPointerDown','makeCustomerOrder'),env);
  env.staffMonitorZoomActive=true;
  vm.runInContext('handleCheckoutWorldPointerDown({button:0})',env);
  assert.deepEqual(calls.splice(0),['stock button']);
  env.staffMonitorZoomActive=false;env.posZoomActive=true;env.front=true;env.footExteriorActive=true;
  vm.runInContext('handleCheckoutWorldPointerDown({},true)',env);
  assert.deepEqual(calls.splice(0),['POS button']);
  env.hits.delete(pos.screen);
  vm.runInContext('handleCheckoutWorldPointerDown({button:0})',env);
  assert.deepEqual(calls,[]);
  assert.equal(env.checkoutPointerHandled,true);
});
test('POS zoom locks the camera to the actual monitor world pose while picking',()=>{
  const pos=functionBlock('enterPhysicalPosZoom','exitPhysicalPosZoom');
  assert.match(pos,/\.lookAt\(zoomCameraPosition,screenCenter,camera\.up\)/);
  assert.match(pos,/setLockedSeatCameraPose\(posZoomView.position,posZoomView.quaternion\)/);
  assert.match(page,/else if\(posZoomActive&&posZoomView\)\{\s*setLockedSeatCameraPose\(/);
  const ray=functionBlock('setCheckoutRayFromPointer','touchPhysicalCheckoutScreen');
  assert.match(ray,/const view=event&&!controls\.isLocked&&footExteriorActive&&!posZoomActive&&!staffMonitorZoomActive\?footExteriorCamera:camera;/);
  assert.match(ray,/view\.updateWorldMatrix\(true,false\);\s*checkoutRaycaster\.setFromCamera\(checkoutPointerNdc,view\)/);
});
