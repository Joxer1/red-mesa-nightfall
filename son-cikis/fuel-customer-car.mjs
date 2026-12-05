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
    const tire=new T.Mesh(new T.CylinderGeometry(.31,.31,.23,12),rubber);
    tire.rotation.z=Math.PI*.5;tire.position.set(x*.89,.33,z);root.add(tire);
    const hub=new T.Mesh(new T.CylinderGeometry(.155,.155,.026,8),rim);
    hub.rotation.z=Math.PI*.5;hub.position.set(x*1.017,.33,z);root.add(hub);
  }
  for(const x of [-.65,.65]){
    box(root,x,.72,2.135,.35,.14,.035,headlight);
    box(root,x,.69,-2.137,.32,.11,.04,red);
  }
  box(root,0,1.19,.82,1.52,.60,.032,glass,.24);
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
  return {root,driverGlass,occupant,update(parked,id,time,talking){
    paint.color.setHex(colors[Math.max(0,id-1)%colors.length]);
    driverGlass.position.y=1.17-.57*(parked?Math.min(1,time*3.1):0);
    driverGlass.visible=!parked||time<.34;
    head.rotation.y=parked?-.85+.1*Math.sin(time*2.1):0;
    head.rotation.z=talking?Math.sin(time*5)*.08:0;
  }};
}

// Fixed roster order guarantees a late-joining peer gets the same driver even
// if its character downloads finished in a different order. No extra rigs.
export const fuelDriverRoster=Object.freeze(['gas-attendant-f','cashier','yard-worker','office-worker']);
export function fuelDriverForSale(id){
  let seed=Number(id)>>>0;
  seed=Math.imul(seed^(seed>>>16),0x45d9f3b);seed=Math.imul(seed^(seed>>>16),0x45d9f3b);
  return fuelDriverRoster[(seed^(seed>>>16))>>>0 & 3];
}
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
  ctx.drawImage(image,0,0);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height), rgba=data.data, paint=sedanPaintColors[index];
  for(let i=0;i<rgba.length;i+=4){
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
    if(r<165||g<r*.312||g>r*.54||b<r*.24||b>r*.41)continue;
    const light=r/235;
    for(let c=0;c<3;c++)rgba[i+c]=paint[c]*light;
  }
  ctx.putImageData(data,0,0);
  const variant=map.clone();variant.source=new T.Source(canvas);variant.needsUpdate=true;
  palette.set(index,variant);return variant;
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
  let asset,pane,paneY=0,driver,lastId=-1,lastModel=null,lastChoice=null,paintSource=null,paintMaterial=null,lastPaint=-1;
  let previous={parked:false,id:0,time:0,talking:false,driverIndex:undefined};
  const turn=new T.Quaternion(),basis=new T.Quaternion(),axis=new T.Vector3();
  const carRotation=new T.Quaternion(),parentRotation=new T.Quaternion();
  const rootUp=new T.Vector3(0,1,0);
  const target=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  function removeDriver(){if(driver){cabin.remove(driver.rig);driver=null;}}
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
      for(let i=0;i<4;i++){aimBone(fore,hand,target,.85);aimBone(up,hand,target,.85);}
    }
    return {rig,head:bones.head,rest:bones.head.quaternion.clone()};
  }
  function update(parked,id,time,talking,driverIndex){
    previous={parked,id,time,talking,driverIndex};
    fallback.update(parked,id,time,talking);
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
    fallback.occupant.visible=!driver;
    if(pane){
      pane.position.y=paneY-.43*(parked?Math.min(1,Math.max(0,time)/.34):0);
      pane.visible=!parked||time<.34;
    }
    // Turn toward the real driver-side aperture and lightly tilt while
    // speaking. This quaternion works with rotated/sloped Mixamo bones.
    if(driver){
      const head=driver.head;
      root.getWorldQuaternion(carRotation);
      head.parent.getWorldQuaternion(parentRotation).invert();
      axis.copy(rootUp).applyQuaternion(carRotation).applyQuaternion(parentRotation);
      turn.setFromAxisAngle(axis,parked?-.95*Math.min(1,Math.max(0,time)*3):0);
      head.quaternion.copy(driver.rest).premultiply(turn);
      if(parked&&talking)head.rotateZ(Math.sin(time*12)*.065);
    }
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
      if(o.material?.transparent){o.material=o.material.clone();o.material.depthWrite=false;}
      else if(o.name.toLowerCase().startsWith('body')&&o.material?.name==='colormap'&&o.material.map){
        paintSource=o.material.map;paintMaterial=o.material.clone();o.material=paintMaterial;
      }
    });
    root.add(model);interior.visible=true;
    fallback.root.visible=false;
    // If a GLB or rig failed to load, show the small fallback occupant through
    // the same clear opening, while keeping the selected ID stable.
    cabin.attach(fallback.occupant);
    update(previous.parked,previous.id,previous.time,previous.talking,previous.driverIndex);
    return true;
  }).catch(()=>false);
  return {root,ready,update,get driverGlass(){return pane||fallback.driverGlass;}};
}
