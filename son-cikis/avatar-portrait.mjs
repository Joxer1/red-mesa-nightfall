// Local in-play portrait. Reuses the character menu's existing WebGL context;
// renders only the selected avatar's head, neck and collar, never the world
// or camera pixels. The camera expression packet is the same data used by
// the multiplayer avatar, and nothing here changes gameplay or sends data.
import {createCampFacialActing} from './camp-facial-acting.mjs?v=room-face3';
import {ROOM_AVATAR_FACE_PROFILES} from './room-avatar-face-profiles.mjs?v=1';
import {readCameraExpression,cameraAvatarLook} from './camera-face-control.mjs?v=4';
import {applyAvatarHeadLook} from './room-avatar-voice.mjs?v=camera5';

const KEY='son-cikis.avatar-portrait.v1';
const visiblePieces=/^(head|neck|chest|upperchest)$/i;
export function mountAvatarPortrait({THREE,mobile=false,settings,getRenderer,getSource,cloneCharacter,getPacket,canDraw=()=>true}={}){
  const doc=document,buttonKey=KEY;
  let preferred=true,failed=false;
  try{preferred=localStorage.getItem(buttonKey)!=='off';}catch{}
  const root=doc.createElement('aside');root.className='avatar-portrait';root.hidden=true;
  root.setAttribute('role','img');root.setAttribute('aria-label','Karakterinin yüzü');
  const light=doc.createElement('span');light.className='avatar-portrait-dot';light.setAttribute('aria-hidden','true');root.append(light);
  doc.body.append(root);
  const pref=doc.createElement('label');pref.className='avatar-portrait-setting menu-field';pref.textContent='Oyun içi yüz portresi';
  const check=doc.createElement('input');check.type='checkbox';check.checked=preferred;check.setAttribute('aria-label','Oyun içi yüz portresini göster');
  pref.append(check);settings?.insertBefore(pref,settings.querySelector('#menu-control-help'));
  check.addEventListener('change',()=>{preferred=check.checked;failed=false;try{localStorage.setItem(buttonKey,preferred?'on':'off');}catch{}});
  const scene=new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xf5ebdb,0x4a342b,2.2));
  const key=new THREE.DirectionalLight(0xffd5af,2);key.position.set(-1,2,3);scene.add(key);
  const rim=new THREE.DirectionalLight(0xacd9f3,.8);rim.position.set(1,.6,-2);scene.add(rim);
  const camera=new THREE.OrthographicCamera(-.3,.3,.3,-.3,.01,8);
  const facial=createCampFacialActing(THREE,{profiles:ROOM_AVATAR_FACE_PROFILES});
  let model=null,tag=null,rig=null,ownedMaterials=[],mounted=null,originalParent=null,originalNext=null,originalSize=null,originalRatio=1,originalTab=null,originalAria=null,changed=true,lastPacket='',nextAt=-Infinity;
  const size=new THREE.Vector2(),center=new THREE.Vector3(),extent=new THREE.Vector3();
  function unload(){
    if(model){facial.dispose(model);scene.remove(model);}
    for(const material of ownedMaterials)material.dispose();ownedMaterials=[];
    model=null;tag=null;rig=null;changed=true;lastPacket='';nextAt=-Infinity;
  }
  function load(source){
    unload();
    if(!source?.gltf)return false;
    model=cloneCharacter(source.gltf);model.rotation.set(0,0,0);model.visible=true;
    let headMesh=null,head=null,neck=null;
    model.traverse(node=>{
      if(node.isBone){
        if(/^mixamorig[:_]?head$/i.test(node.name))head=node;
        if(/^mixamorig[:_]?neck$/i.test(node.name))neck=node;
      }
      if(!node.isMesh)return;
      node.visible=visiblePieces.test(node.name||'');
      if(/^head$/i.test(node.name)&&node.isSkinnedMesh)headMesh=node;
      if(node.visible&&/^(chest|upperchest)$/i.test(node.name)&&source.color){
        const tint=old=>{const copy=old.clone();copy.color?.set(source.color);ownedMaterials.push(copy);return copy;};
        node.material=Array.isArray(node.material)?node.material.map(tint):tint(node.material);
      }
    });
    if(!headMesh||!head){unload();return false;}
    scene.add(model);scene.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(headMesh,true);
    bounds.getCenter(center);bounds.getSize(extent);
    const height=Math.max(extent.x,extent.y)*1.32;
    if(!Number.isFinite(height)||height<.01){unload();return false;}
    const half=height/2;camera.left=-half;camera.right=half;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();
    center.y-=extent.y*.065;
    camera.position.set(center.x,center.y,center.z+2);camera.lookAt(center);
    rig={head,neck,headBase:head.quaternion.clone(),neckBase:neck?.quaternion.clone()};
    tag=source.tag;return true;
  }
  function restoreCanvas(){
    if(!mounted)return;
    const canvas=mounted.domElement;
    if(originalParent){
      if(originalNext?.parentNode===originalParent)originalParent.insertBefore(canvas,originalNext);
      else originalParent.append(canvas);
    }
    mounted.setPixelRatio(originalRatio);mounted.setSize(originalSize.x,originalSize.y,false);
    if(originalTab===null)canvas.removeAttribute('tabindex');else canvas.setAttribute('tabindex',originalTab);
    if(originalAria===null)canvas.removeAttribute('aria-label');else canvas.setAttribute('aria-label',originalAria);
    canvas.removeAttribute('aria-hidden');mounted=null;originalParent=null;changed=true;
  }
  function mountCanvas(renderer){
    if(mounted===renderer)return;
    restoreCanvas();mounted=renderer;
    const canvas=renderer.domElement;originalParent=canvas.parentNode;originalNext=canvas.nextSibling;
    originalSize=renderer.getSize(size).clone();originalRatio=renderer.getPixelRatio();
    originalTab=canvas.getAttribute('tabindex');originalAria=canvas.getAttribute('aria-label');
    canvas.setAttribute('aria-hidden','true');canvas.removeAttribute('aria-label');canvas.setAttribute('tabindex','-1');
    renderer.setPixelRatio(1);renderer.setSize(mobile?96:128,mobile?96:128,false);
    root.insertBefore(canvas,light);
    changed=true;nextAt=-Infinity;
  }
  function hide(){if(!root.hidden)root.hidden=true;restoreCanvas();}
  function draw(now,visible){
    if(failed||!preferred||!visible||doc.hidden){hide();return;}
    const renderer=getRenderer?.(),source=getSource?.();
    if(!renderer||!source?.gltf||renderer.getContext()?.isContextLost?.()){hide();return;}
    if(source.tag!==tag&&!load(source)){hide();return;}
    if(!model)return;
    mountCanvas(renderer);if(root.hidden)root.hidden=false;
    if(now<nextAt)return;
    const packet=getPacket?.(now)??null,face=readCameraExpression(packet),signature=face?packet.join(','):'';
    const tracked=String(Boolean(face));if(root.dataset.tracked!==tracked)root.dataset.tracked=tracked;
    if(!changed&&signature===lastPacket)return; // A static portrait costs no extra draws.
    if(!canDraw()){nextAt=now+1000/(mobile?24:30);return;} // The main game has GPU priority.
    nextAt=now+1000/(mobile?24:30);
    rig.head.quaternion.copy(rig.headBase);
    if(rig.neck&&rig.neckBase)rig.neck.quaternion.copy(rig.neckBase);
    const look=cameraAvatarLook(packet);
    if(look)applyAvatarHeadLook(THREE,rig,look,1);
    if(face)facial.apply(model,{time:now/1000,liveSpeech:true,cameraFace:{...face,weight:1}});
    else facial.dispose(model);
    renderer.render(scene,camera);
    changed=false;lastPacket=signature;
  }
  function tick(now,visible){try{draw(now,visible);}catch(error){failed=true;console.warn('Yüz portresi kapatıldı:',error);hide();unload();}}
  return {tick,hide,dispose(){hide();unload();root.remove();pref.remove();}};
}
