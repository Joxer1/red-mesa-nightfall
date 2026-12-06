import {firstPersonHandData} from './first-person-hand.mjs?v=point2';
export const READY_HANDS_URL=new URL('./assets/station-scenery/player-hands/wrad-arms.glb?v=1',import.meta.url).href;
const DIGITS=['index','middle','ring','pinky','thumb'];
const HEIGHT=.62,TEST_Y=-.27;
let kit=null;
const palettes=new WeakMap();
export function createCartoonLimbMaterial(THREE,color,{sleeve=false,fallback=false}={}){
  let gradientMap=palettes.get(THREE);
  if(!gradientMap){
    gradientMap=new THREE.DataTexture(new Uint8Array([93,178,255]),3,1,THREE.RedFormat);
    gradientMap.minFilter=gradientMap.magFilter=THREE.NearestFilter;
    gradientMap.generateMipmaps=false;gradientMap.needsUpdate=true;
    palettes.set(THREE,gradientMap);
  }
  const material=new THREE.MeshToonMaterial({color,gradientMap,vertexColors:sleeve||fallback,
    emissive:new THREE.Color(color),emissiveIntensity:sleeve?.23:.31});
  material.customProgramCacheKey=()=>sleeve?'cartoon-cuff-v2':fallback?'cartoon-fallback-v2':'cartoon-skin-v2';
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float ink = (1.0-smoothstep(.12,.30,abs(dot(normal,normalize(vViewPosition)))))*.82;
      vec3 pigment=clamp(outgoingLight,0.0,1.0);
      outgoingLight=mix(pigment,vec3(.023,.012,.027),ink);
      #include <opaque_fragment>
    `);
  };
  return material;
}

export function createCartoonSleeveGeometry(THREE){
  // Keep this fit in wrist space: the final band ends inside the palm.
  // A narrow cuff is intentional, especially when the hand is edge-on.
  const geometry=new THREE.LatheGeometry([
    new THREE.Vector2(0,-.31),new THREE.Vector2(.071,-.31),
    new THREE.Vector2(.070,-.285),new THREE.Vector2(.060,.08),
    new THREE.Vector2(.047,.224),new THREE.Vector2(.046,.243),
    new THREE.Vector2(.049,.248),new THREE.Vector2(.047,.29),
    new THREE.Vector2(.041,.305),new THREE.Vector2(0,.31),
  ],12);
  geometry.parameters.height=HEIGHT;
  const colors=[];
  const pos=geometry.attributes.position;
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i),shade=y>=.29?.41:y>=.243?.61:y>=.224?.86:1;
    colors.push(shade,shade,shade);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return geometry;
}

const safeScale=(a,b)=>Math.max(.68,Math.min(1.45,a/Math.max(.001,b)));

function sideTemplate(THREE,mesh,side){
  const suffix=side==='right'?'r':'l',sign=side==='right'?1:-1;
  const lookup=name=>mesh.skeleton.bones.find(b=>b.name.replace(/[._]/g,'').toLowerCase()===name.replace(/[._]/g,'').toLowerCase());
  const wrist=lookup('wrist.'+suffix);
  if(!wrist)throw new Error('Missing WRAD wrist '+side);
  const inverse=new THREE.Matrix4().copy(wrist.matrixWorld).invert(),toWrist=new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
  const toMetres=new THREE.Matrix4().set(0,0,-.165*sign,0,.111*sign,0,0,0,0,-.106,0,0,0,0,0,1);
  const convert=new THREE.Matrix4().multiplyMatrices(toMetres,toWrist),nm=new THREE.Matrix3().getNormalMatrix(convert);
  const g=mesh.geometry,attr=g.attributes;
  const bones=DIGITS.flatMap(d=>[1,2,3].map(i=>lookup('finger_'+d+i+'.'+suffix)));
  if(bones.some(b=>!b))throw new Error('Incomplete hand phalanges '+side);
  const ids=new Map(bones.map((b,i)=>[mesh.skeleton.bones.indexOf(b),i+1]));
  const rest=[new THREE.Vector3(),...bones.map(b=>new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(inverse).applyMatrix4(toMetres))];
  const tips=[];
  for(let d=0;d<5;d++){
    const b=bones[d*3+2],target=rest[d*3+3];
    const ray=new THREE.Vector3(0,1,0).applyMatrix4(b.matrixWorld).applyMatrix4(inverse).applyMatrix4(toMetres).sub(target).normalize();
    const key=mesh.skeleton.bones.indexOf(b),ends=[];
    for(let i=0;i<attr.position.count;i++){
      if(attr.skinIndex.getX(i)!==key||attr.skinWeight.getX(i)<.45)continue;
      const v=new THREE.Vector3().fromBufferAttribute(attr.position,i).applyMatrix4(convert);
      ends.push([v.clone().sub(target).dot(ray),v]);
    }
    ends.sort((a,b)=>b[0]-a[0]);
    const probe=ends.slice(0,4);
    const p=probe.reduce((sum,row)=>sum.add(row[1]),new THREE.Vector3());
    tips.push(probe.length?p.multiplyScalar(1/probe.length):target.clone().addScaledVector(ray,.019));
  }
  const hand={p:[],n:[],uv:[],j:[],w:[],i:[]};
  const seen=new Map(),normal=new THREE.Vector3();
  const points=Array.from({length:attr.position.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(attr.position,i).applyMatrix4(toWrist));
  const sideScore=i=>{
    const b=mesh.skeleton.bones[attr.skinIndex.getX(i)]?.name||'';
    return b.endsWith('.'+suffix)||b.endsWith(suffix)?1:0;
  };
  function output(i){
    if(seen.has(i))return seen.get(i);
    const next=seen.size;seen.set(i,next);
    const p=points[i].clone();p.y=Math.max(TEST_Y,p.y);
    hand.p.push(...p.applyMatrix4(toMetres).toArray());
    hand.n.push(...normal.fromBufferAttribute(attr.normal,i).applyNormalMatrix(nm).toArray());
    for(let j=0;j<4;j++){
      hand.j.push(ids.get(attr.skinIndex.getComponent(i,j))??0);
      hand.w.push(attr.skinWeight.getComponent(i,j));
    }
    hand.uv.push(attr.uv.getX(i),attr.uv.getY(i));
    return next;
  }
  for(let i=0;i<g.index.count;i+=3){
    const a=[g.index.getX(i),g.index.getX(i+1),g.index.getX(i+2)];
    if(a.reduce((total,id)=>total+sideScore(id),0)<2||!a.some(j=>points[j].y>TEST_Y))continue;
    a.forEach(j=>hand.i.push(output(j)));
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(hand.p,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(hand.uv,2));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(hand.n,3));
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(hand.j,4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(hand.w,4));
  geo.setIndex(hand.i);geo.userData.wradSharedGeometry=true;geo.computeBoundingSphere();
  return {rest,tips,hand:geo};
}

export function installReadyHandRig(THREE,gltf){
  let mesh=null;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(node=>{if(node.isSkinnedMesh)mesh=node;});
  if(!mesh?.material?.map||!mesh.geometry.index)throw new Error('Invalid skinned WRAD asset');
  const material=createCartoonLimbMaterial(THREE,0xe6ad85);
  material.userData.wradSharedMaterial=true;
  kit={left:sideTemplate(THREE,mesh,'left'),right:sideTemplate(THREE,mesh,'right'),material};
  return Boolean(kit.left.hand.index.count&&kit.right.hand.index.count);
}

function buildPose(THREE,template,paths){
  const pose=[null];
  for(let i=0;i<5;i++){
    const path=paths[i+1].map(v=>new THREE.Vector3(...v.slice(0,3)));
    // Weighted guides select the knuckle, two bends and actual fingertip,
    // rather than trying to curl all digits by the same Euler angle.
    const N=path.length-1, guides=[path[0],path[Math.max(1,Math.round(N*.32))],path[Math.max(2,Math.round(N*.68))],path[N]];
    const n=1+i*3,next=[...template.rest.slice(n,n+3),template.tips[i]];
    for(let j=0;j<3;j++){
      const from=next[j+1].clone().sub(next[j]),to=guides[j+1].clone().sub(guides[j]);
      const q=new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(),to.clone().normalize());
      // Scale along the joint only; keep the source silhouette across each digit.
      const f=from.clone().normalize(),a=safeScale(to.length(),from.length())-1;
      const elongate=new THREE.Matrix4().set(
        1+a*f.x*f.x,a*f.x*f.y,a*f.x*f.z,0,
        a*f.y*f.x,1+a*f.y*f.y,a*f.y*f.z,0,
        a*f.z*f.x,a*f.z*f.y,1+a*f.z*f.z,0,0,0,0,1);
      pose.push({anchor:guides[j],quaternion:q,elongate});
    }
  }
  return pose;
}

export function createReadyHand(THREE,side,mode,skin=null){
  const t=kit?.[side];if(!t)return null;
  const bones=t.rest.map((v,i)=>{
    const b=new THREE.Bone();b.position.copy(v);
    b.name=i?DIGITS[Math.floor((i-1)/3)]+' '+((i-1)%3+1):'wrist';return b;
  });
  let material=kit.material;
  if(skin){
    material=createCartoonLimbMaterial(THREE,skin);material.userData.wradSharedMaterial=false;
  }
  const hand=new THREE.SkinnedMesh(t.hand,material);
  hand.name='WRAD · rigged '+side+' '+mode;
  hand.add(...bones);
  hand.updateMatrixWorld(true);
  hand.bind(new THREE.Skeleton(bones));
  hand.frustumCulled=false;
  const a=buildPose(THREE,t,firstPersonHandData(side,mode).paths);
  const b=mode==='scanner'||mode==='flashlight'?buildPose(THREE,t,firstPersonHandData(side,mode,1).paths):a;
  const matrix=new THREE.Matrix4(),elong=new THREE.Matrix4(),rot=new THREE.Quaternion(),unit=new THREE.Vector3(1,1,1),anchor=new THREE.Vector3();
  let last=-1;
  hand.userData.readyHandPose=amount=>{
    const p=Math.max(0,Math.min(1,amount));
    if(last===p)return;last=p;
    for(let i=1;i<bones.length;i++){
      const u=a[i],v=b[i];
      if(a!==b&&((mode==='scanner'&&i>3)||(mode==='flashlight'&&i<13))&&p!==0)continue;
      anchor.lerpVectors(u.anchor,v.anchor,p);rot.copy(u.quaternion).slerp(v.quaternion,p);
      for(let j=0;j<16;j++)elong.elements[j]=THREE.MathUtils.lerp(u.elongate.elements[j],v.elongate.elements[j],p);
      matrix.compose(anchor,rot,unit).multiply(elong);
      bones[i].matrixAutoUpdate=false;bones[i].matrix.copy(matrix);bones[i].matrixWorldNeedsUpdate=true;
    }
  };
  const index=a[3];
  hand.userData.contactTip=t.tips[0].clone().sub(t.rest[3]).applyMatrix4(index.elongate)
    .applyQuaternion(index.quaternion).add(index.anchor);
  hand.userData.fingerTips=t.tips;
  hand.userData.bindFingerRoots=t.rest;
  hand.userData.readyHandPose(0);
  if(mode==='tap'){
    // Contact must use a posed, weighted vertex. The old nominal bone tip
    // could match the screen while a curled knuckle hid it from the camera.
    hand.updateMatrixWorld(true);
    const {position,skinIndex,skinWeight}=t.hand.attributes;
    const forward=new THREE.Vector3(...firstPersonHandData(side,'tap').paths[1].at(-1).slice(0,3))
      .sub(a[1].anchor).normalize();
    const vertex=new THREE.Vector3(),tips=[];
    for(let i=0;i<position.count;i++){
      if(skinIndex.getX(i)<2||skinIndex.getX(i)>3||skinWeight.getX(i)<.55)continue;
      hand.applyBoneTransform(i,vertex.fromBufferAttribute(position,i));
      tips.push([vertex.dot(forward),vertex.clone()]);
    }
    tips.sort((x,y)=>y[0]-x[0]);
    if(tips.length){
      hand.userData.contactTip.copy(tips[0][1]);
      hand.userData.padSurface=tips.filter(t=>t[0]>=tips[0][0]-.042).map(t=>t[1]);
    }
    hand.userData.indexAxis=forward;
  }
  return hand;
}
export function setReadyHandPressure(hand,pressure){
  if(hand?.userData.readyHandPose)hand.userData.readyHandPose(pressure);
  else if(hand?.morphTargetInfluences)hand.morphTargetInfluences[0]=pressure;
}
