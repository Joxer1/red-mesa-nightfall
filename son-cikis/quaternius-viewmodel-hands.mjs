// The player can see the selected avatar's hands without changing the old
// camera animation or the transforms of props. The mesh below is baked from
// the avatar's real skeleton and materials per pose, not re-modelled.
const modes=Object.freeze({left:{leftHoldHand:'grip'},right:{
  rightOpenHand:'open',rightGripHand:'grip',rightTapHand:'point',rightFist:'fist'
}});
const digits=['index','middle','ring','pinky'];
const comps=['getX','getY','getZ','getW'];
const norm=name=>String(name??'').toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[^a-z0-9]/g,'');
const sign=side=>side==='left'?1:-1;
function represent(T,actor,side){
  const nodes=new Map(),suffix=side==='left'?'l':'r';
  actor.traverse(o=>{if(o.isBone)nodes.set(norm(o.name),o);});
  const find=(raw,canonical)=>nodes.get(side+canonical)??nodes.get(raw+suffix);
  const wrist=find('hand','hand');
  const knuckles=digits.map(d=>find(d+'01','hand'+d+'1'));
  const indexEnd=find('index04leaf','handindex4');
  const indexDistal=find('index03','handindex3');
  const mesh=actor.getObjectByName('hand_'+suffix.toUpperCase());
  if(!wrist||knuckles.some(k=>!k)||!mesh?.isSkinnedMesh||!indexEnd||!indexDistal)return null;
  actor.updateWorldMatrix(true,true);
  const point=b=>b.getWorldPosition(new T.Vector3());
  const origin=point(wrist),ks=knuckles.map(point);
  const toward=ks.reduce((v,p)=>v.add(p),new T.Vector3()).multiplyScalar(.25).sub(origin);
  const palmLength=toward.length();
  if(palmLength<.018||palmLength>.24)return null;
  const z=toward.normalize().negate(),x=ks[0].clone().sub(ks[3]).multiplyScalar(sign(side));
  x.addScaledVector(z,-x.dot(z)).normalize();
  const y=z.clone().cross(x).normalize();
  if(y.lengthSq()<.5)return null;
  const scale=T.MathUtils.clamp(.078/palmLength,.75,1.45);
  // In the existing view hand basis the palm extends down -Z. Its +Z edge
  // sinks under the animated sleeve instead of leaving a gap at the wrist.
  const matrix=new T.Matrix4().makeBasis(x,y,z).setPosition(origin).invert().premultiply(new T.Matrix4().makeScale(scale,scale,scale));
  return {mesh,matrix,wrist,indexEnd,indexDistal,scale};
}
function bake(T,actor,rig){
  const {mesh,matrix,indexEnd,indexDistal}=rig;
  actor.updateWorldMatrix(true,true);
  const geometry=mesh.geometry.clone(),source=mesh.geometry.attributes;
  const points=[],normals=[],v=new T.Vector3(),n=new T.Vector3(),sum=new T.Vector3();
  const world=matrix.clone().multiply(mesh.matrixWorld);
  const endpoint=indexEnd.getWorldPosition(new T.Vector3()).applyMatrix4(matrix);
  const ray=endpoint.clone().sub(indexDistal.getWorldPosition(new T.Vector3()).applyMatrix4(matrix)).normalize();
  const ids=new Set([mesh.skeleton.bones.indexOf(indexEnd),mesh.skeleton.bones.indexOf(indexDistal)]);
  const jointNormals=mesh.skeleton.bones.map((bone,i)=>new T.Matrix3().getNormalMatrix(world.clone()
    .multiply(mesh.bindMatrixInverse).multiply(bone.matrixWorld).multiply(mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix)));
  let tip=endpoint,at=-Infinity;
  for(let i=0;i<source.position.count;i++){
    mesh.getVertexPosition(i,v).applyMatrix4(world);
    points.push(v.x,v.y,v.z);
    sum.set(0,0,0);
    let tipWeight=0;
    for(let k=0;k<source.skinIndex.itemSize;k++){
      const idx=source.skinIndex[comps[k]](i),w=source.skinWeight[comps[k]](i);
      if(!w||!jointNormals[idx])continue;
      if(source.normal)sum.addScaledVector(n.fromBufferAttribute(source.normal,i).applyMatrix3(jointNormals[idx]),w);
      if(ids.has(idx))tipWeight+=w;
    }
    if(source.normal)normals.push(...sum.normalize().toArray());
    const along=v.dot(ray);
    if(tipWeight>.53&&along>at){at=along;tip=v.clone();}
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  if(normals.length)geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  else geometry.computeVertexNormals();
  // The original material/UVs and true weighted shape remain, but the
  // temporary full-body cloning and skinning are not drawn every frame.
  geometry.deleteAttribute('skinIndex');geometry.deleteAttribute('skinWeight');
  geometry.morphAttributes={};
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  const box=geometry.boundingBox,d=box.getSize(new T.Vector3());
  if(d.x<.04||d.x>.32||d.y>.36||d.z<.05||d.z>.45||box.max.z<-.006||box.max.z>.15){
    geometry.dispose();return null;
  }
  return {geometry,material:mesh.material,tip};
}
export function createQuaterniusViewmodelHands(T,{source,cloneAvatar,fingerPose,hands}={}){
  if(!source?.userData?.quaterniusPlayerMesh||typeof cloneAvatar!=='function'||!hands?.root||!fingerPose?.pose)return null;
  const actor=cloneAvatar(source);
  if(!actor||actor===source)return null;
  const rigs=Object.fromEntries(Object.keys(modes).map(side=>[side,represent(T,actor,side)]));
  if(!rigs.left||!rigs.right){
    for(const skeleton of new Set([rigs.left?.mesh.skeleton,rigs.right?.mesh.skeleton]))skeleton?.dispose?.();
    return null;
  }
  const active=[],cache={},cuff=new T.Vector3(),wrist=new T.Vector3(),target=new T.Vector3();
  let disposed=false;
  function restore(){
    for(const {native,legacy} of active){
      native.visible=false;
      // Do not unhide a stale mesh from a replaced/rebuilt hands root.
      if(legacy.parent===native.parent)legacy.visible=true;
    }
    active.length=0;
  }
  function template(side,mode){
    const key=side+'-'+mode;
    if(Object.hasOwn(cache,key))return cache[key];
    if(!fingerPose.pose(actor,side,mode,1)){cache[key]=null;return null;}
    const shape=bake(T,actor,rigs[side]);
    fingerPose.restore(actor,side);
    if(!shape){cache[key]=null;return null;}
    const mesh=new T.Mesh(shape.geometry,shape.material);
    mesh.name='Native '+side+' '+mode+' • camera hand';
    mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=false;
    mesh.userData.contactTip=shape.tip;
    cache[key]=mesh;
    return mesh;
  }
  function draw({allow=()=>false,contactOf=()=>null}={}){
    restore();
    if(disposed||!hands.root.visible)return 0;
    for(const [side,shapeNames] of Object.entries(modes)){
      const anchor=hands[side+'Anchor'],sleeve=hands[side+'Arm'];
      if(!anchor?.visible||!sleeve?.visible)continue;
      const len=sleeve.geometry?.parameters?.height;
      if(!Number.isFinite(len)||len<.25||sleeve.scale.y<.08||sleeve.scale.y>2.15)continue;
      // The standard camera sleeve ends along local +Y. The check is in
      // hand metres, so translating/rotating the camera cannot falsify it.
      sleeve.localToWorld(cuff.set(0,len*.494,0));anchor.worldToLocal(cuff);
      for(const [property,mode] of Object.entries(shapeNames)){
        const legacy=hands[property];
        if(!legacy?.visible||legacy.parent!==anchor||!allow(side,mode,legacy))continue;
        if(Math.max(...legacy.scale.toArray())>1.4||Math.min(...legacy.scale.toArray())<.52)continue;
        wrist.copy(legacy.position);
        if(cuff.distanceTo(wrist)>.055)continue;
        const native=template(side,mode);
        if(!native)continue;
        if(native.parent!==anchor)anchor.add(native);
        native.position.copy(legacy.position);native.quaternion.copy(legacy.quaternion);native.scale.copy(legacy.scale);
        native.layers.mask=legacy.layers.mask;native.renderOrder=legacy.renderOrder;
        native.visible=false;
        const contact=contactOf(side,mode,legacy);
        if(contact?.point){
          if(!contact.point.isVector3)continue;
          native.localToWorld(target.copy(native.userData.contactTip));
          const max=Number.isFinite(contact.maxGap)?T.MathUtils.clamp(contact.maxGap,.004,.040):.018;
          if(target.distanceTo(contact.point)>max)continue;
        }else if(mode==='point')continue; // a scripted press needs its measured target.
        legacy.visible=false;native.visible=true;active.push({native,legacy});
        break;
      }
    }
    return active.length;
  }
  function dispose(){
    if(disposed)return;restore();disposed=true;
    for(const mesh of Object.values(cache))if(mesh){mesh.removeFromParent();mesh.geometry.dispose();}
    const skeletons=new Set();actor.traverse(o=>{if(o.isSkinnedMesh)skeletons.add(o.skeleton);});
    for(const skeleton of skeletons)skeleton?.dispose?.();
  }
  return {draw,restore,dispose};
}
