import {buildRouteWheelRig,createRouteWheelMotion} from './route-wheel-visual.mjs';
import {windscreenMaterial} from './auto-glass.mjs?v=1';
import {createCampFacialActing} from './camp-facial-acting.mjs?v=npc-speech1';
import {ROOM_AVATAR_FACE_PROFILES} from './room-avatar-face-profiles.mjs?v=1';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone as cloneSkinned} from 'three/addons/utils/SkeletonUtils.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
// An original low-poly visitor car with a real opening at the driver's side.
// No glass covers the driver when the window rolls down at the pump.
function buildFallbackCar(T){
  const root=new T.Group();root.name='Customer car with open driver window';
  const tone=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.78,flatShading:true,...extra});
  const paint=tone(0x547c7a),rubber=tone(0x21272c),rim=tone(0x8e9b9e),seat=tone(0x354751);
  const skin=tone(0xbd8b6c),hair=tone(0x30282a),coat=tone(0xb17b4a);
  const glass=tone(0x7caaba,{transparent:true,opacity:.30,depthWrite:false});
  const headlight=new T.MeshBasicMaterial({color:0xffebbb}),red=new T.MeshBasicMaterial({color:0xc74738});
  function box(parent,x,y,z,w,h,d,mat,rx=0){
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.rotation.x=rx;parent.add(m);return m;
  }
  box(root,0,.62,0,1.86,.55,4.25,paint);
  box(root,0,.84,1.46,1.64,.18,1.3,paint);
  box(root,0,.81,-1.57,1.66,.17,1.15,paint);
  box(root,0,.46,2.13,1.70,.12,.13,rim);box(root,0,.46,-2.13,1.70,.12,.13,rim);
  box(root,0,1.52,-.05,1.63,.095,1.68,paint);
  for(const x of [-.79,.79]){
    box(root,x,1.19,.79,.065,.67,.068,paint,.24);
    box(root,x,1.18,-.91,.072,.67,.085,paint,-.18);
    box(root,x,1.17,-.24,.062,.62,.055,paint);
  }
  for(const x of [-1,1])for(const z of [-1.39,1.37]){
    const axle=new T.Group();axle.name='wheel-'+(z>0?'front':'back')+'-'+(x>0?'left':'right');
    axle.position.set(x*.89,.33,z);root.add(axle);
    const tire=new T.Mesh(new T.CylinderGeometry(.31,.31,.23,12),rubber);
    tire.rotation.z=Math.PI*.5;axle.add(tire);
    const hub=new T.Mesh(new T.CylinderGeometry(.155,.155,.026,8),rim);
    hub.rotation.z=Math.PI*.5;hub.position.x=x*.127;axle.add(hub);
  }
  for(const x of [-.65,.65]){
    box(root,x,.72,2.135,.35,.14,.035,headlight);
    box(root,x,.69,-2.137,.32,.11,.04,red);
  }
  box(root,0,1.19,.82,1.52,.60,.032,windscreenMaterial(T,true),.24);
  box(root,0,1.17,-.93,1.50,.58,.030,glass,-.18);
  box(root,.80,1.17,-.05,.036,.56,1.60,glass);
  box(root,-.80,1.17,-.59,.04,.55,.62,glass);
  const driverGlass=box(root,-.80,1.17,.29,.04,.56,.90,glass);
  driverGlass.name='Roll-down driver window';
  for(const x of [-.40,.40])box(root,x,1.01,-.22,.47,.55,.19,seat,-.15);
  const occupant=new T.Group();root.add(occupant);
  box(occupant,-.39,1.028,.095,.36,.39,.25,coat);
  const head=new T.Group();head.position.set(-.39,1.328,.17);occupant.add(head);
  const face=new T.Mesh(new T.IcosahedronGeometry(.168,0),skin);face.scale.set(.89,1.11,.95);head.add(face);
  const cap=new T.Mesh(new T.IcosahedronGeometry(.175,0),hair);cap.position.y=.075;cap.scale.set(.92,.63,.91);head.add(cap);
  for(const x of [-.057,.057])box(head,x,.003,.135,.027,.022,.015,rubber);
  box(root,-.39,1.02,.62,.28,.055,.07,rubber);
  // Keep the body material batches small for the mobile renderer.
  const buckets=new Map();
  for(const part of [...root.children]){
    if(!part.isMesh||part===driverGlass)continue;
    part.updateMatrix();
    const bucket=buckets.get(part.material)||[];
    bucket.push(part.geometry.applyMatrix4(part.matrix));
    buckets.set(part.material,bucket);root.remove(part);
  }
  for(const [material,parts] of buckets){
    const merged=mergeGeometries(parts,false);
    if(merged){root.add(new T.Mesh(merged,material));for(const part of parts)part.dispose();}
    else for(const part of parts)root.add(new T.Mesh(part,material));
  }
  const colors=[0x547c7a,0x6b7696,0xa48245,0x74465a];
  return {root,driverGlass,occupant,head,update(parked,id,time,talking,lookYaw,bonk=0){
    paint.color.setHex(colors[Math.max(0,id-1)%colors.length]);
    driverGlass.position.y=1.17-.57*(parked?Math.min(1,time*3.1):0);
    driverGlass.visible=!parked||time<.34;
    head.rotation.y=lookYaw??(parked?-.85+.1*Math.sin(time*2.1):0);
    head.rotation.z=talking?Math.sin(time*5)*.08:0;
    head.rotation.x=.32*bonk;
    head.position.set(-.39,1.328-.185*bonk,.17+.105*bonk);
  }};
}

// Fixed roster order guarantees a late-joining peer gets the same driver even
// if its character downloads finished in a different order. No extra rigs.
// Use the authored seated clip for through-traffic drivers only when their
// reaction becomes visible. The pooled car carries at most one driver rig.
export function createTrafficDriverRig(THREE,gltf,id){
  if(!gltf?.scene)return null;
  const rig=cloneSkinned(gltf.scene);
  const clip=gltf.animations?.find(o=>o.name.toLowerCase().replace(/[^a-z]/g,'')==='sitdesk')||
    gltf.animations?.find(o=>o.name.toLowerCase()==='sit');
  let head;
  rig.traverse(node=>{
    if(node.isBone&&/^mixamorig[:_]?head$/i.test(node.name))head=node;
    if(node.isMesh){node.castShadow=false;node.receiveShadow=false;}
  });
  if(!clip||!head)return null;
  const mixer=new THREE.AnimationMixer(rig);
  mixer.clipAction(clip).play();mixer.setTime(Math.min(.75,clip.duration*.25));
  rig.name='Licensed seated road driver: '+id;
  rig.updateWorldMatrix(true,true);
  const scale=.68;
  const eye=head.getWorldPosition(new THREE.Vector3());
  rig.scale.multiplyScalar(scale);
  rig.position.set(-eye.x*scale,.075-eye.y*scale,-eye.z*scale);
  const faces=createCampFacialActing(THREE,{profiles:ROOM_AVATAR_FACE_PROFILES});
  const rest=head.quaternion.clone();
  return {rig,dispose(){faces.dispose(rig);},apply(frame){
    const anger=frame?.anger||0;
    head.quaternion.copy(rest);
    if(frame?.speaking)head.rotateZ(.037*Math.sin(frame.time*8.2)*anger);
    return faces.apply(rig,frame);
  }};
}
import {fuelDriverRoster,fuelDriverForSale} from './driver-cast.mjs';
export {fuelDriverRoster,fuelDriverForSale};
export const fuelWindowInteraction=Object.freeze([-.88,1.25,.22]);
const sedanAsset=new URL('./assets/fuel-visitors/kenney-sedan-window.glb?v=1',import.meta.url).href;
let sedanPromise;
function getSedan(){
  return sedanPromise??=new GLTFLoader().loadAsync(sedanAsset).catch(error=>{
    console.warn('Fuel visitor sedan unavailable; keeping local fallback.',error);return null;
  });
}
const sedanPaintColors=Object.freeze([[0,0,0],[55,127,147],[200,168,117],[115,147,89]]);
const sedanPaintMaps=new WeakMap();
function sedanPaint(T,map,index){
  if(!index||!map?.image||typeof document==='undefined')return map;
  let palette=sedanPaintMaps.get(map);
  if(!palette){palette=new Map([[0,map]]);sedanPaintMaps.set(map,palette);}
  if(palette.has(index))return palette.get(index);
  const image=map.image,canvas=document.createElement('canvas');
  canvas.width=image.width;canvas.height=image.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx||!canvas.width||!canvas.height)return map;
  if(!palette.original){
    ctx.drawImage(image,0,0);
    palette.original=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    palette.panels=[];
    for(let i=0;i<palette.original.length;i+=4){
      const r=palette.original[i],g=palette.original[i+1],b=palette.original[i+2];
      if(r>=165&&g>=r*.312&&g<=r*.54&&b>=r*.24&&b<=r*.41)palette.panels.push(i);
    }
    palette.panels=Uint32Array.from(palette.panels);
  }
  const data=ctx.createImageData(canvas.width,canvas.height),rgba=data.data,paint=sedanPaintColors[index];
  rgba.set(palette.original);
  for(const i of palette.panels){
    const light=rgba[i]/235;
    for(let c=0;c<3;c++)rgba[i+c]=paint[c]*light;
  }
  ctx.putImageData(data,0,0);
  const variant=map.clone();variant.source=new T.Source(canvas);variant.needsUpdate=true;
  palette.set(index,variant);
  if(palette.size===sedanPaintColors.length)palette.original=palette.panels=null;
  return variant;
}
export function createFuelCustomerCar(T,{getCharacters=()=>null,loadModel=getSedan}={}){
  const fallback=buildFallbackCar(T);
  const root=new T.Group();root.name='Fuel customer vehicle';root.add(fallback.root);
  const cabin=new T.Group();cabin.name='Seated fuel customer';root.add(cabin);
  const driverColor=new T.MeshStandardMaterial({color:0x2a3236,roughness:.91,flatShading:true});
  const wheelMaterial=new T.MeshStandardMaterial({color:0x171c22,roughness:.90,flatShading:true});
  const interior=new T.Group();interior.visible=false;root.add(interior);
  function box(x,y,z,w,h,d,rx=0){
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),driverColor);
    m.position.set(x,y,z);m.rotation.x=rx;interior.add(m);
  }
  box(-.40,.78,-.10,.42,.10,.48);
  box(-.40,1.00,-.28,.43,.47,.13,-.15);
  box(.39,.82,-.13,.46,.14,.48);
  box(.39,1.02,-.29,.44,.47,.13,-.15);
  const wheel=new T.Mesh(new T.TorusGeometry(.131,.020,5,14),wheelMaterial);
  wheel.position.set(-.40,1.02,.36);wheel.rotation.x=-.42;interior.add(wheel);
  box(-.40,1.018,.365,.24,.035,.028,.16);
  const wheelMotion=createRouteWheelMotion(),fallbackWheels=buildRouteWheelRig(T,fallback.root,.31);
  let assetWheels;
  function updateWheels(dt=0,reset=false){
    const motion=wheelMotion.sample(root.position.x,root.position.z,root.rotation.y,dt,reset);
    (assetWheels||fallbackWheels).apply(motion);
  }
  let asset,pane,paneY=0,driver,lastId=-1,lastModel=null,lastChoice=null,paintSource=null,paintMaterial=null,lastPaint=-1;
  const driverFaces=createCampFacialActing(T,{profiles:ROOM_AVATAR_FACE_PROFILES});
  let dialogueFace=null,driverSeated=true;
  function setDialogueFace(frame){
    dialogueFace=frame;
    if(previous.parked)update(previous.parked,previous.id,previous.time,Boolean(frame),previous.driverIndex,previous.frame);
    return true;
  }
  let previous={parked:false,id:0,time:0,talking:false,driverIndex:undefined,frame:null};
  const turn=new T.Quaternion(),basis=new T.Quaternion(),axis=new T.Vector3();
  const carRotation=new T.Quaternion(),parentRotation=new T.Quaternion();
  const rootUp=new T.Vector3(0,1,0);
  const target=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  const leftGesture=new T.Group(),wheelContact=new T.Group(),fallbackArm=new T.Group();
  const gestureColor=new T.MeshStandardMaterial({color:0xc59a80,roughness:.91,flatShading:true,
    emissive:0x5d3020,emissiveIntensity:.18});
  const sleeveMaterial=new T.MeshStandardMaterial({color:0x8f654a,roughness:.88,flatShading:true});
  function gestureBox(parent,label,size,x,y,z,material=gestureColor){
    const mesh=new T.Mesh(new T.BoxGeometry(...size),material);mesh.name=label;mesh.position.set(x,y,z);parent.add(mesh);
    return mesh;
  }
  leftGesture.name='Waiting driver raised middle finger';
  gestureBox(leftGesture,'Palm',[.094,.105,.064],0,.035,0);
  for(let n=0;n<3;n++)gestureBox(leftGesture,'Folded finger',[.029,.039,.076],-.031+n*.031,.094,.004);
  const finger=gestureBox(leftGesture,'Extended middle finger',[.029,.133,.033],0,.156,0);
  finger.rotation.z=-.035;
  gestureBox(leftGesture,'Tucked thumb',[.035,.071,.079],-.05,.048,.016).rotation.z=-.33;
  wheelContact.name='Driver palm contacts steering wheel horn';
  gestureBox(wheelContact,'Horn palm',[.125,.06,.105],0,0,0);
  gestureBox(wheelContact,'Knuckles',[.105,.038,.042],0,-.008,.064);
  const sleeveGeo=new T.BoxGeometry(.095,1,.10);
  const armUpper=new T.Mesh(sleeveGeo,sleeveMaterial),armLower=new T.Mesh(sleeveGeo,sleeveMaterial);
  fallbackArm.add(armUpper,armLower);
  const comicStars=new T.Group();comicStars.name='Wheel bonk cartoon stars';
  const starOutline=new T.Shape();
  for(let n=0;n<10;n++){
    const r=n%2?.033:.070,a=(n/5)*Math.PI+Math.PI/2;
    const x=r*Math.cos(a),y=r*Math.sin(a);
    if(n===0)starOutline.moveTo(x,y);else starOutline.lineTo(x,y);
  }
  starOutline.closePath();
  const starGeo=new T.ShapeGeometry(starOutline),starMat=new T.MeshBasicMaterial({color:0xffd35b,side:T.DoubleSide});
  for(let i=0;i<3;i++)comicStars.add(new T.Mesh(starGeo,starMat));
  const comicMouth=new T.Mesh(new T.SphereGeometry(1,9,6),
    new T.MeshBasicMaterial({color:0x3a171c}));
  comicMouth.name='Cartoon yell mouth';comicMouth.scale.set(.037,.040,.009);
  root.add(leftGesture,wheelContact,fallbackArm,comicStars,comicMouth);
  comicStars.visible=comicMouth.visible=false;
  const vertical=new T.Vector3(0,1,0),viewPoint=new T.Vector3(),wrist=new T.Vector3();
  const handTarget=new T.Vector3(),lowerWrist=new T.Vector3(),kinetic=new T.Vector3();
  const handLocalDirection=new T.Vector3(),armOrigin=new T.Vector3(),armElbow=new T.Vector3();
  const hue=[0xc59a80,0xbc8d70,0xa06a4d,0xd0a98c];
  const bonkHead=new T.Vector3(),facePoint=new T.Vector3(),pitchAxis=new T.Vector3(1,0,0);
  const faceDirection=new T.Vector3(),faceForward=new T.Vector3(0,0,1);
  function removeDriver(){if(driver){driverFaces.dispose(driver.rig);cabin.remove(driver.rig);driver=null;}}
  function aimBone(joint,child,location,weight=1){
    const pivot=joint.getWorldPosition(a),vectorA=child.getWorldPosition(b).sub(pivot);
    const vectorB=c.copy(location).sub(pivot);
    if(Math.min(vectorA.lengthSq(),vectorB.lengthSq())<1e-8)return;
    turn.setFromUnitVectors(vectorA.normalize(),vectorB.normalize()).multiply(joint.getWorldQuaternion(basis));
    turn.premultiply(joint.parent.getWorldQuaternion(parentRotation).invert());
    joint.quaternion.slerp(turn,weight);joint.updateWorldMatrix(true,true);
  }
  function fitDriver(gltf,id){
    const rig=cloneSkinned(gltf.scene),bones={};rig.name='Fuel driver: '+id;
    rig.traverse(o=>{if(o.isBone)bones[o.name.toLowerCase().replace(/^mixamorig:?/,'').replace(/[^a-z0-9]/g,'')]=o;});
    const clip=gltf.animations?.find(o=>o.name.toLowerCase().replace(/[^a-z]/g,'')==='sitdesk')||
      gltf.animations?.find(o=>o.name.toLowerCase()==='sit');
    if(!clip||!bones.head)return null;
    // Evaluate the reusable seated clip on its clone, not on the playable
    // avatar or the same character currently serving as a store customer.
    const mixer=new T.AnimationMixer(rig);mixer.clipAction(clip).play();mixer.setTime(Math.min(.75,clip.duration*.25));
    rig.updateWorldMatrix(true,true);
    const h=bones.head.getWorldPosition(new T.Vector3()),s=.69;
    rig.scale.multiplyScalar(s);rig.position.set(-.40-h.x*s,1.287-h.y*s,.016-h.z*s);
    cabin.add(rig);rig.updateWorldMatrix(true,true);
    // Reuse seated elbows as the natural bend direction; lightly bring forearms
    // up to the steering wheel instead of leaving the original desk gesture.
    for(const [side,x] of [['left',-.302],['right',-.498]]){
      const up=bones[side+'arm'],fore=bones[side+'forearm'],hand=bones[side+'hand'];
      if(!up||!fore||!hand)continue;
      root.localToWorld(target.set(x,1.019,.344));
      for(let i=0;i<5;i++){aimBone(fore,hand,target,.85);aimBone(up,hand,target,.85);}
    }
    const arms=['left','right'].map(side=>{
      const up=bones[side+'arm'],fore=bones[side+'forearm'],hand=bones[side+'hand'];
      return up&&fore&&hand?{up,fore,hand,rest:[up.quaternion.clone(),fore.quaternion.clone(),hand.quaternion.clone()],
        posed:false,side:root.worldToLocal(up.getWorldPosition(new T.Vector3())).x}:null;
    }).filter(Boolean).sort((a,b)=>a.side-b.side);
    const spine=bones.spine1||bones.spine||bones.spine2;
    return {rig,head:bones.head,rest:bones.head.quaternion.clone(),arms,
      spine,spineRest:spine?.quaternion.clone(),origin:rig.position.clone(),bonked:false};
  }
  function articulate(arm,point,weight){
    if(!arm||weight<=.001&&!arm.posed)return null;
    arm.posed=weight>.001;
    arm.up.quaternion.copy(arm.rest[0]);arm.fore.quaternion.copy(arm.rest[1]);arm.hand.quaternion.copy(arm.rest[2]);
    arm.up.updateWorldMatrix(true,true);
    if(weight<=.001)return null;
    root.localToWorld(target.copy(point));
    // Iterate from the seated rest pose per frame; the FK chain keeps its
    // original limb lengths and places the wrist on the window or wheel.
    for(let i=0;i<10;i++){aimBone(arm.fore,arm.hand,target,.9);aimBone(arm.up,arm.hand,target,.86);}
    arm.up.quaternion.slerp(arm.rest[0],1-weight);arm.fore.quaternion.slerp(arm.rest[1],1-weight);
    arm.up.updateWorldMatrix(true,true);
    return root.worldToLocal(arm.hand.getWorldPosition(wrist));
  }
  function fallbackSegment(mesh,from,to){
    mesh.position.lerpVectors(from,to,.5);
    handLocalDirection.subVectors(to,from);
    const len=handLocalDirection.length();
    if(len>.001)mesh.quaternion.setFromUnitVectors(vertical,handLocalDirection.divideScalar(len));
    mesh.scale.y=len;
  }
  function applySeatVisibility(){
    // Fallback may still be under its own vehicle, or reparented to the
    // cabin after asynchronous GLB loading. Both representations obey one flag.
    cabin.visible=driverSeated;
    fallback.occupant.visible=driverSeated&&!driver;
    if(driver)driver.rig.visible=driverSeated;
    if(!driverSeated)for(const part of [leftGesture,wheelContact,fallbackArm,comicStars,comicMouth])part.visible=false;
  }
  function setDriverSeated(value){
    const next=Boolean(value),changed=next!==driverSeated;
    driverSeated=next;applySeatVisibility();
    if(changed&&next)update(previous.parked,previous.id,previous.time,previous.talking,previous.driverIndex,previous.frame);
  }
  function update(parked,id,time,talking,driverIndex,frame){
    previous={parked,id,time,talking,driverIndex,frame};
    let lookYaw=frame&&!frame.speechOnly?0:undefined;
    if(parked&&frame?.target&&Number.isFinite(frame.target.x)&&Number.isFinite(frame.target.z)){
      root.worldToLocal(viewPoint.set(frame.target.x,1.3,frame.target.z));
      const dx=viewPoint.x+.40,dz=viewPoint.z-.016;
      const yaw=Math.atan2(dx,dz);
      lookYaw=(frame.road?Math.max(-1.19,Math.min(.79,yaw)):Math.max(-1.48,Math.min(-.62,yaw)))*frame.look;
    }
    const bonk=parked?(frame?.bonk||0):0,stars=parked?(frame?.stars||0):0,yell=parked?(frame?.yell||0):0;
    const shrug=parked?(frame?.shrug||0):0;
    if(frame?.rage>0)lookYaw=(lookYaw||0)+Math.sin((frame.elapsed||0)*17)*.32*frame.rage;
    else if(yell>.001)lookYaw=(lookYaw||-.82)*yell+Math.sin((frame.elapsed||0)*13)*.14*shrug;
    fallback.update(parked,id,time,talking,lookYaw,bonk);
    if(!asset&&!root.visible)return;
    if(paintMaterial){
      const shade=Math.max(0,id-1)%sedanPaintColors.length;
      if(shade!==lastPaint){
        paintMaterial.map=sedanPaint(T,paintSource,shade);lastPaint=shade;
      }
    }
    const chosen=Number.isInteger(driverIndex)&&fuelDriverRoster[driverIndex]||fuelDriverForSale(id),characters=getCharacters();
    const gltf=id>0?characters?.get(chosen):null;
    if(id!==lastId||gltf!==lastModel||chosen!==lastChoice){
      lastId=id;lastModel=gltf;lastChoice=chosen;removeDriver();
      if(gltf)driver=fitDriver(gltf,chosen);
    }
    root.userData.fuelDriverId=id>0?chosen:null;
    applySeatVisibility();
    if(pane){
      pane.position.y=paneY-.43*(parked?Math.min(1,Math.max(0,time)/.34):0);
      pane.visible=!parked||time<.34;
    }
    if(!driverSeated)return;
    // Turn toward the real driver-side aperture and lightly tilt while
    // speaking. This quaternion works with rotated/sloped Mixamo bones.
    if(driver){
      const head=driver.head;
      root.getWorldQuaternion(carRotation);
      const reactionActive=Math.abs(bonk)>.001;
      if(reactionActive||driver.bonked){
        driver.rig.position.copy(driver.origin);
        if(driver.spine){
          driver.spine.quaternion.copy(driver.spineRest);
          driver.spine.parent.getWorldQuaternion(parentRotation).invert();
          axis.copy(pitchAxis).applyQuaternion(carRotation).applyQuaternion(parentRotation);
          turn.setFromAxisAngle(axis,.62*bonk);
          driver.spine.quaternion.premultiply(turn);
        }
        if(reactionActive){
          // Take the forehead to the steering wheel without stretching the
          // neck. A small seat-to-wheel lean completes the torso rotation.
          root.worldToLocal(head.getWorldPosition(bonkHead));
          driver.rig.position.z+=Math.max(-.08,Math.min(.12,.232*bonk-(bonkHead.z-.016)));
          driver.rig.position.y+=Math.max(-.14,Math.min(.09,-.151*bonk-(bonkHead.y-1.287)));
        }
        driver.bonked=reactionActive;
      }
      head.parent.getWorldQuaternion(parentRotation).invert();
      axis.copy(rootUp).applyQuaternion(carRotation).applyQuaternion(parentRotation);
      turn.setFromAxisAngle(axis,lookYaw??(parked?-.95*Math.min(1,Math.max(0,time)*3):0));
      head.quaternion.copy(driver.rest).premultiply(turn);
      if(parked&&talking)head.rotateZ(Math.sin(time*12)*.065);
      if(Math.abs(bonk)>.001){
        axis.copy(pitchAxis).applyQuaternion(carRotation).applyQuaternion(parentRotation);
        turn.setFromAxisAngle(axis,.21*bonk);head.quaternion.premultiply(turn);
      }
    }
    const flip=parked?(frame?.flip||0):0,hornArm=parked?(frame?.hornArm||0):0;
    const press=parked?(frame?.hornPress||0):0;
    leftGesture.visible=flip>.20;
    wheelContact.visible=hornArm>.36;
    fallbackArm.visible=!driver&&(leftGesture.visible||wheelContact.visible||shrug>.18);
    wheel.scale.y=1-.05*press;
    comicStars.visible=stars>.025;
    if(comicStars.visible){
      const age=Math.min(.63,Math.max(0,(frame?.elapsed||0)-.72));
      for(const [i,star] of comicStars.children.entries()){
        star.position.set(-.70-.11*i,1.24+.075*i+age*.20,.45-.16*i+age*(i-1)*.42);
        star.rotation.set(.08*i,-Math.PI/2+.45*i,.38*i+age*4);
        star.scale.setScalar(.45+.58*stars);
      }
    }
    const speech=parked?(frame?.speech||dialogueFace):null;
    const acting=driver&&driverFaces.apply(driver.rig,{time:(frame?.elapsed??time)+(id%7)*.41,
      role:id%2,lookX:lookYaw===undefined?0:Math.max(-.5,Math.min(.5,lookYaw*.36)),
      anger:frame?.rage||yell*.82,...speech});
    const mouthAmount=speech?speech.speechLevel:yell;
    comicMouth.visible=!acting&&mouthAmount>.055;
    if(comicMouth.visible){
      const head=driver?.head||fallback.head;
      root.worldToLocal(head.getWorldPosition(facePoint));
      const mouthYaw=lookYaw||0;
      faceDirection.copy(faceForward).applyAxisAngle(vertical,mouthYaw);
      comicMouth.position.copy(facePoint).addScaledVector(faceDirection,driver?.094:.150);
      comicMouth.position.y-=driver?.037:.047;
      comicMouth.rotation.y=mouthYaw;
      comicMouth.scale.set(.026+.018*mouthAmount,.010+.043*mouthAmount,.009);
    }
    gestureColor.color.setHex(hue[Math.max(0,id-1)%hue.length]);
    // Upper wrist is slightly inside the open pane so the knuckles remain
    // readable underneath the roof and don't float outside the door.
    handTarget.set(-.78,1.23,.26);
    if(shrug>0)handTarget.set(-.61-.13*shrug,1.08+.19*shrug,.16+.11*Math.sin((frame.elapsed||0)*7)*shrug);
    const raised=articulate(driver?.arms[0],handTarget,Math.max(flip,shrug));
    if(leftGesture.visible){
      leftGesture.position.copy(raised||kinetic.set(-.66-.12*flip,1.03+.21*flip,.26));
      leftGesture.rotation.set(-.11,-Math.PI/2+.13*(lookYaw||0),-.09);
      leftGesture.scale.setScalar(.82+.18*flip);
    }
    lowerWrist.set(-.40,1.040+.11*(1-press),.338-.11*(1-press));
    const hitting=articulate(driver?.arms[1],lowerWrist,hornArm);
    if(wheelContact.visible){
      wheelContact.position.copy(hitting||lowerWrist);
      wheelContact.rotation.set(-.40,0,0);
    }
    if(fallbackArm.visible){
      const left=leftGesture.visible||shrug>.18;
      const focus=leftGesture.visible?leftGesture.position:left?handTarget:wheelContact.position;
      armOrigin.set(left?-.52:-.27,1.12,.10);
      armElbow.copy(armOrigin).lerp(focus,.5).add(kinetic.set(0,-.06,0));
      fallbackSegment(armUpper,armOrigin,armElbow);fallbackSegment(armLower,armElbow,focus);
    }
  }
  function flashlightFace(out){
    return (driver?.head||fallback.head).getWorldPosition(out);
  }
  function flashlightAtWindow(from){
    root.worldToLocal(viewPoint.copy(from));
    return viewPoint.x<-.84&&viewPoint.z>-.78&&viewPoint.z<1.38&&viewPoint.y>.72&&viewPoint.y<2.34;
  }
  function flashlightPose(from,shield,strike){
    if(!driverSeated||shield<=.001&&strike<=.001)return;
    const face=root.worldToLocal(flashlightFace(facePoint));
    root.worldToLocal(viewPoint.copy(from));
    faceDirection.copy(viewPoint).sub(face).normalize();
    handTarget.copy(face).addScaledVector(faceDirection,.15);
    handTarget.y+=.05;
    if(strike>.001){
      handTarget.lerp(target.copy(face).addScaledVector(faceDirection,.59).setY(face.y-.12),strike);
    }
    leftGesture.visible=false;
    if(driver)articulate(driver.arms[0],handTarget,Math.max(shield,strike));
    else{
      fallbackArm.visible=true;
      armOrigin.set(-.57,1.11,.10);
      armElbow.copy(armOrigin).lerp(handTarget,.48);
      armElbow.y-=.10;
      fallbackSegment(armUpper,armOrigin,armElbow);
      fallbackSegment(armLower,armElbow,handTarget);
    }
  }
  function emergencyPropPose(from,weight,out){
    if(!driverSeated||!out||!driver?.arms?.[0]||weight<=.001)return null;
    const face=root.worldToLocal(flashlightFace(facePoint));
    root.worldToLocal(viewPoint.copy(from));
    faceDirection.copy(viewPoint).sub(face).normalize();
    handTarget.copy(face).addScaledVector(faceDirection,.42);
    handTarget.y-=.11;
    leftGesture.visible=false;
    const wristAt=articulate(driver.arms[0],handTarget,weight);
    return wristAt?root.localToWorld(out.copy(wristAt)):null;
  }
  // Loading this small optional sedan does not delay the map or any sale.
  const ready=Promise.resolve().then(loadModel).then(gltf=>{
    if(!gltf?.scene)return false;
    const model=gltf.scene.clone(true),driverPane=model.getObjectByName('DriverPane');
    if(!driverPane)return false;
    asset=model;pane=driverPane;paneY=pane.position.y;
    model.name='Kenney CC0 customer sedan';model.scale.set(1.38,1.24,1.66);
    model.traverse(o=>{
      if(!o.isMesh)return;
      if(o.material?.transparent){
        o.material=o===driverPane?o.material.clone():windscreenMaterial(T);
        o.material.depthWrite=false;
      }
      else if(o.name.toLowerCase().startsWith('body')&&o.material?.name==='colormap'&&o.material.map){
        paintSource=o.material.map;paintMaterial=o.material.clone();o.material=paintMaterial;
      }
    });
    root.add(model);assetWheels=buildRouteWheelRig(T,model,.31);interior.visible=true;
    fallback.root.visible=false;
    // If a GLB or rig failed to load, show the small fallback occupant through
    // the same clear opening, while keeping the selected ID stable.
    cabin.attach(fallback.occupant);
    update(previous.parked,previous.id,previous.time,previous.talking,previous.driverIndex,previous.frame);
    return true;
  }).catch(()=>false);
  function socialPose(gesture,progress){
    if(!driverSeated||!previous.parked||previous.time<.34||!Number.isFinite(progress)||progress<0||progress>1)return;
    const head=driver?.head||fallback.head;
    if(!head)return;
    const weight=Math.sin(progress*Math.PI)**2;
    if(gesture==='nod')head.rotateX(.18*weight*Math.sin(progress*Math.PI*4));
    else if(gesture==='shake')head.rotateY(.32*weight*Math.sin(progress*Math.PI*5));
  }
  return {root,ready,update,updateWheels,setDriverSeated,setDialogueFace,flashlightFace,flashlightAtWindow,flashlightPose,emergencyPropPose,socialPose,
    get driverGlass(){return pane||fallback.driverGlass;}};
}
