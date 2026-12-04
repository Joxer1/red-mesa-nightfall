import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import './style.css';

const root = document.querySelector('#game');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111316);
scene.fog = new THREE.FogExp2(0x111316, 0.014);
const playerBody = new THREE.Group();
playerBody.name = 'PlayerBody';
scene.add(playerBody);
const pitchPivot = new THREE.Group();
pitchPivot.name = 'PitchPivot';
playerBody.add(pitchPivot);
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.08, 180);
camera.rotation.order = 'YXZ';
camera.position.set(0, 1.62, 0);
pitchPivot.add(camera);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
const renderScale = 0.55;
function resizeRenderTarget(){ renderer.setSize(Math.max(320, Math.floor(innerWidth*renderScale)), Math.max(200, Math.floor(innerHeight*renderScale)), false); renderer.domElement.style.width='100%'; renderer.domElement.style.height='100%'; }
resizeRenderTarget();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
root.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0x76849a, 0x21180f, 0.44));
const moon = new THREE.DirectionalLight(0x8195a9, 0.45); moon.position.set(-14, 24, 8); scene.add(moon);
const mat = (color, roughness=1, extra={}) => new THREE.MeshStandardMaterial({color, roughness, ...extra});
const dirt = mat(0x51453c), road = mat(0x27292b), concrete = mat(0x66605a), red = mat(0x79382e), faded = mat(0x9a8559), black = mat(0x111314), pale = mat(0xc8b992), rust = mat(0x633c2b), glass = new THREE.MeshStandardMaterial({color:0x293039, roughness:.4, metalness:.08, emissive:0x171d22});
const boxGeo = new THREE.BoxGeometry(1,1,1);
function box(name, x,y,z, sx,sy,sz, material, shadows=true) {
 const o = new THREE.Mesh(boxGeo, material); o.name=name; o.position.set(x,y,z); o.scale.set(sx,sy,sz); o.castShadow=shadows; o.receiveShadow=true; scene.add(o); return o;
}
function cylinder(name,x,y,z,r1,r2,h,material,seg=8) {const o=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,seg),material);o.name=name;o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;scene.add(o);return o;}
// Big readable silhouettes and low-poly terrain.
box('desert',0,-.43,0,120,.8,110,dirt,false);
box('highway',0,-.015,0,8,.045,112,road,false);
for(let z=-52;z<=52;z+=8) box('road dash',0,.012,z,.12,.02,3.4,faded,false);
for (const side of [-1,1]) {
  box('road shoulder',side*5,-.07,0,2,.08,112,concrete,false);
  for (let i=0;i<26;i++) {
    const x=side*(9+Math.random()*33), z=-50+Math.random()*100, h=1+Math.random()*5;
    const rock=cylinder('mesa rock',x,h/2-.05,z,.5+Math.random()*1.4,.5+Math.random()*1.8,h, i%3?rust:dirt,5+Math.floor(Math.random()*3));
    rock.rotation.z=(Math.random()-.5)*.15;
    if(i%4===0) cylinder('dead tree trunk',x,h+1,z,.12,.23,2.4,black,5);
  }
}
// Station footprint: service building, canopy and forecourt
box('station forecourt',-12,.025,-8,29,.12,24,concrete,false);
box('station building',-18,2.25,-12,13,4.5,10,red);
box('front shop',-18,2.4,-6.91,12,3.9,.08,black);
for(let x=-22;x<=-14;x+=4) box('shop window',x,2.45,-6.84,3.2,2.2,.06,glass,false);
box('shop door',-18,1.5,-6.81,1.5,3,.08,mat(0x38332d));
box('roof trim',-18,4.58,-12,13.3,.22,10.2,black);
box('canopy',-8,4.1,-8,8,.28,15,pale);
for(const x of [-11.3,-4.7]) for(const z of [-13.5,-2.5]) box('canopy post',x,2.05,z,.2,4.1,.2,black);
for (const x of [-10,-6]) {
 box('fuel pump base',x,.75,-7,.9,1.5,.8,red);
 box('fuel pump screen',x,1.25,-6.58,.58,.36,.035,black);
 box('fuel pump screen glow',x,1.25,-6.55,.42,.18,.025,mat(0x84a298,1,{emissive:0x233c34}));
 cylinder('pump hose',x+.42,.78,-7,.04,.04,.9,black,6);
}
// Windows glints, sand props, roadside wreckage
const warmLight= new THREE.PointLight(0xffb86b,5,18,1.7); warmLight.position.set(-18,3.7,-8); scene.add(warmLight);
const canopyLight=new THREE.PointLight(0xe4c99c,11,22,1.8); canopyLight.position.set(-8,3.8,-8); scene.add(canopyLight);
box('sign post',-29,4,-8,.18,8,.18,black);
box('station sign',-29,7.5,-8,5,2.2,.22,red);
box('sign face',-29,7.5,-7.86,4.55,1.7,.04,mat(0x211c18));
// Distant hills, angular low-poly silhouettes
for(const side of [-1,1]) for(let j=0;j<6;j++) {
 const x=side*(46+j*7), h=8+Math.random()*14;
 const hill=new THREE.Mesh(new THREE.ConeGeometry(12+Math.random()*10,h,5),mat(j%2?0x39332f:0x423a34));hill.position.set(x,h/2-1,25-j*18);hill.rotation.y=Math.random()*1.5;scene.add(hill);
}
// Load supplied low-poly OBJ models with vertex colors preserved.
const objLoader = new OBJLoader();
function loadObj(path, position, scale, opts={}) { return new Promise(resolve=>objLoader.load(path, obj=>{
   obj.position.set(...position); obj.scale.setScalar(scale); obj.rotation.y=opts.rotation||0;
   obj.traverse(c=>{if(!c.isMesh)return; const source=c.geometry; const hasColor=!!source.getAttribute('color');
     const m=new THREE.MeshStandardMaterial({color:hasColor?0xffffff:(opts.color||0x77736a), vertexColors:hasColor, roughness:1, flatShading:true});c.material=m;c.castShadow=true;c.receiveShadow=true;
   }); scene.add(obj); resolve(obj);
 },undefined,()=>resolve(null))); }
const gulPromise=loadObj(import.meta.env.BASE_URL + 'assets/gul.obj',[-16,0,-4],1.05,{rotation:Math.PI});
const cashierPromise=loadObj(import.meta.env.BASE_URL + 'assets/cashier.obj',[-18,0,-9.1],1.0,{rotation:0});
const hero= new THREE.Group(); scene.add(hero); hero.position.set(0,0,8);
const playerLamp=new THREE.SpotLight(0xe9dfc7,24,25,Math.PI/5,0.38,1.4); playerLamp.position.set(0,0,0);playerLamp.target.position.set(0,0,-1);camera.add(playerLamp);camera.add(playerLamp.target);
// Ambient dust motes
const dustGeo=new THREE.BufferGeometry(); const dustCount=250; const dustPos=new Float32Array(dustCount*3);
for(let i=0;i<dustCount;i++){dustPos[i*3]=(Math.random()-.5)*65;dustPos[i*3+1]=Math.random()*7;dustPos[i*3+2]=(Math.random()-.5)*75;}
dustGeo.setAttribute('position',new THREE.BufferAttribute(dustPos,3)); const dust=new THREE.Points(dustGeo,new THREE.PointsMaterial({color:0xcbb995,size:.045,transparent:true,opacity:.4}));scene.add(dust);
const keys=new Set(); addEventListener('keydown',e=>{keys.add(e.key.toLowerCase()); if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(e.key.toLowerCase()))e.preventDefault(); if(e.key.toLowerCase()==='e') interact();}); addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
let locked=false,started=false;
const canvas = renderer.domElement;
const controls = new PointerLockControls(camera, canvas);
// FPS mouse look: raw Pointer Lock deltas, yaw on body, pitch on camera pivot.
controls.enabled = false;
let cameraYaw = 0;
let cameraPitch = 0;
function resetLookInput() {
  // Do not reset yaw/pitch on lock/unlock. Only discard stale input.
}
function applyLookDelta(dx, dy) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  const gain = 0.002 * controls.pointerSpeed;
  cameraYaw -= dx * gain;
  cameraPitch -= dy * gain;
  cameraPitch = THREE.MathUtils.clamp(cameraPitch, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
  playerBody.rotation.y = cameraYaw;
  pitchPivot.rotation.x = cameraPitch;
}
document.addEventListener('mousemove', event => {
  if (!locked || document.pointerLockElement !== canvas) return;
  applyLookDelta(event.movementX, event.movementY);
});
window.addEventListener('blur', () => { resetLookInput(); keys.clear(); });
document.querySelector('#build-version').textContent = 'SÜRÜM 0.3.2 · FPS MOUSELOOK';
const sensitivityInput=document.querySelector('#look-sensitivity'),sensitivityValue=document.querySelector('#sensitivity-value');
const savedSensitivity=Number(localStorage.getItem('redMesaMouseSensitivity'));
controls.pointerSpeed=Number.isFinite(savedSensitivity)&&savedSensitivity>=0.2&&savedSensitivity<=1.4?savedSensitivity:0.6;
sensitivityInput.value=String(controls.pointerSpeed);sensitivityValue.value=controls.pointerSpeed.toFixed(1)+'×';
sensitivityInput.addEventListener('input',()=>{controls.pointerSpeed=Number(sensitivityInput.value);sensitivityValue.value=controls.pointerSpeed.toFixed(1)+'×';localStorage.setItem('redMesaMouseSensitivity',String(controls.pointerSpeed));});
const settingsButton=document.querySelector('#settings-button'),settingsPanel=document.querySelector('#settings-panel');
settingsButton.addEventListener('click',()=>{settingsPanel.classList.toggle('hidden');if(!settingsPanel.classList.contains('hidden'))controls.unlock();});
document.querySelector('#settings-close').addEventListener('click',()=>settingsPanel.classList.add('hidden'));
controls.addEventListener('lock',()=>{locked=true;resetLookInput();});
controls.addEventListener('unlock',()=>{locked=false;resetLookInput();keys.clear();});
const startBtn=document.querySelector('#start-screen');
async function captureMouse() {
  if (document.pointerLockElement === canvas) return;
  try {
    await canvas.requestPointerLock({ unadjustedMovement: true });
  } catch (error) {
    if (error.name === 'NotSupportedError') {
      try { await canvas.requestPointerLock(); return; } catch {}
    }
    document.querySelector('#hint').textContent = 'Bakmak için sol tuşa basılı tutup sürükle';
  }
}
startBtn.addEventListener('click', event => {
  started = true;
  startBtn.classList.add('gone');
  if (event.pointerType !== 'touch' && matchMedia('(any-pointer:fine)').matches) captureMouse();
});
let dragId = null, lastX = 0, lastY = 0;
canvas.addEventListener('pointerdown', event => {
  if (!started || locked || dragId !== null || event.button !== 0) return;
  dragId = event.pointerId;
  lastX = event.clientX;
  lastY = event.clientY;
  canvas.setPointerCapture(dragId);
  if (event.pointerType === 'mouse') captureMouse();
});
canvas.addEventListener('pointermove', event => {
  if (locked || event.pointerId !== dragId) return;
  const gain = event.pointerType === 'touch' ? 1.75 : 1;
  applyLookDelta((event.clientX-lastX) * gain, (event.clientY-lastY) * gain);
  lastX = event.clientX;
  lastY = event.clientY;
});
canvas.addEventListener('lostpointercapture', () => { dragId = null; });
document.querySelectorAll('[data-key]').forEach(b=>{const k=b.dataset.key;b.addEventListener('pointerdown',e=>{e.preventDefault();keys.add(k)});for(const n of ['pointerup','pointercancel','pointerleave'])b.addEventListener(n,()=>keys.delete(k));});
document.querySelector('#mobile-use').addEventListener('pointerdown',e=>{e.preventDefault();interact();});
const interaction=document.querySelector('#interaction'), actionText=interaction.querySelector('span'), objective=document.querySelector('#objective'), message=document.querySelector('#message');
const inspectPanel=document.querySelector('#inspect-panel'), inspectCanvas=document.querySelector('#inspect-canvas'), inspectButton=document.querySelector('#inspect-button'), inspectClose=document.querySelector('#inspect-close');
const inspectRenderer=new THREE.WebGLRenderer({canvas:inspectCanvas,antialias:false,alpha:true});inspectRenderer.setPixelRatio(1);inspectRenderer.setSize(320,360,false);inspectRenderer.outputColorSpace=THREE.SRGBColorSpace;inspectRenderer.toneMapping=THREE.ACESFilmicToneMapping;
const inspectScene=new THREE.Scene();inspectScene.background=new THREE.Color(0x171815);inspectScene.fog=new THREE.Fog(0x171815,7,16);
inspectScene.add(new THREE.HemisphereLight(0xb7b4aa,0x28211a,1.5));const inspectKey=new THREE.DirectionalLight(0xffd59a,2.2);inspectKey.position.set(2,4,3);inspectScene.add(inspectKey);
const inspectCamera=new THREE.PerspectiveCamera(35,320/360,.1,30);inspectCamera.position.set(0,1.45,5.2);inspectCamera.lookAt(0,1.2,0);
const inspectFloor=new THREE.Mesh(new THREE.CircleGeometry(2.7,8),new THREE.MeshStandardMaterial({color:0x40382d,roughness:1}));inspectFloor.rotation.x=-Math.PI/2;inspectFloor.position.y=.02;inspectScene.add(inspectFloor);
let inspectModel=null,inspectAngle=0,inspectDrag=false,inspectLastX=0;
function setInspectModel(source){if(inspectModel)inspectScene.remove(inspectModel);inspectModel=source?.clone(true)||null;if(!inspectModel)return;inspectModel.position.set(0,0,0);inspectModel.rotation.y=Math.PI;inspectModel.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.side=THREE.DoubleSide;}});inspectScene.add(inspectModel);const b=new THREE.Box3().setFromObject(inspectModel);const size=b.getSize(new THREE.Vector3());const center=b.getCenter(new THREE.Vector3());inspectModel.position.sub(center);inspectModel.position.y+=size.y/2;inspectCamera.position.set(0,Math.max(size.y*.55,1.35),Math.max(4.2,size.y*2.2));inspectCamera.lookAt(0,size.y*.48,0);}
gulPromise.then(model=>{if(model){inspectButton.disabled=false;setInspectModel(model);}});
inspectButton.addEventListener('click',()=>{inspectPanel.classList.toggle('hidden');if(inspectPanel.classList.contains('hidden')){if(locked)controls.lock();}else controls.unlock();});
inspectClose.addEventListener('click',()=>inspectPanel.classList.add('hidden'));
inspectCanvas.addEventListener('pointerdown',e=>{inspectDrag=true;inspectLastX=e.clientX;inspectCanvas.setPointerCapture(e.pointerId);});
inspectCanvas.addEventListener('pointermove',e=>{if(inspectDrag&&inspectModel){inspectAngle+=(e.clientX-inspectLastX)*.012;inspectLastX=e.clientX;inspectModel.rotation.y=Math.PI+inspectAngle;}});
inspectCanvas.addEventListener('pointerup',()=>inspectDrag=false);inspectCanvas.addEventListener('pointercancel',()=>inspectDrag=false);
let near='';
function interact(){if(!started)return;if(near==='cashier'){showMessage('Kasiyer gözlerini kapıdan ayırmıyor. “Bu saatte yola çıkmayın,” diyor. “Farları gördüm… ama araç sesi duymadım.”');objective.textContent='Yolun ilerisindeki ışıkları araştır';}else if(near==='pump'){showMessage('Pompanın ekranı yanıp sönüyor. Sayaç: 00.0. Hortumdan sıcak bir nefes geliyor.');}else if(near==='door'){showMessage('Kapı kilitli değil. İçeriden eski bir telefon çalıyor.');objective.textContent='Dükkânın içindeki telefonu bul';}else if(near==='sign'){showMessage('RED MESA — 24 SAAT. Tabelanın arkasında bir şey kıpırdıyor.');}}
function showMessage(t){message.textContent=t;message.classList.remove('hidden');clearTimeout(showMessage.timer);showMessage.timer=setTimeout(()=>message.classList.add('hidden'),6500);}
const interactables=[{name:'cashier',label:'Kasiyerle konuş',p:new THREE.Vector3(-18,0,-9.1),r:2.6},{name:'pump',label:'Pompayı incele',p:new THREE.Vector3(-10,0,-7),r:2.1},{name:'door',label:'Dükkân kapısını aç',p:new THREE.Vector3(-18,0,-6.8),r:2.2},{name:'sign',label:'Tabelayı incele',p:new THREE.Vector3(-29,0,-8),r:2.5}];
const clock=new THREE.Clock();
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04);applyLook(dt);
 let f=Number(keys.has('w')||keys.has('arrowup'))-Number(keys.has('s')||keys.has('arrowdown'));let s=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'));
 if(f||s){const len=Math.hypot(f,s);f/=len;s/=len;const speed=keys.has('shift')?5:3.2;const playerYaw=cameraYaw;const forward=new THREE.Vector3(-Math.sin(playerYaw),0,-Math.cos(playerYaw));const right=new THREE.Vector3(Math.cos(playerYaw),0,-Math.sin(playerYaw));playerBody.position.addScaledVector(forward,f*speed*dt);playerBody.position.addScaledVector(right,s*speed*dt);playerBody.position.x=THREE.MathUtils.clamp(playerBody.position.x,-43,43);playerBody.position.z=THREE.MathUtils.clamp(playerBody.position.z,-52,52);}
 const walking=Boolean(f||s);const bob=walking?Math.sin(clock.elapsedTime*(keys.has('shift')?17:12))*.045:0;camera.position.y=1.62+bob;
 const pos=playerBody.position;let found=null;for(const o of interactables){if(pos.distanceTo(o.p)<o.r){found=o;break;}}near=found?.name||'';interaction.classList.toggle('hidden',!found);if(found)actionText.textContent=found.label;
 dust.rotation.y=clock.elapsedTime*.006;renderer.render(scene,camera);if(!inspectPanel.classList.contains('hidden')){if(inspectModel)inspectModel.rotation.y+=(Math.PI+inspectAngle-inspectModel.rotation.y)*.08;inspectRenderer.render(inspectScene,inspectCamera);}}
animate();
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();resizeRenderTarget();});
