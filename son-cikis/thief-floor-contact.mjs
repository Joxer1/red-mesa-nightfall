// Measure the rendered foot/body/head contacts, without building the same
// sample plan again when a new NPC clones the immutable actor geometry.
const geometrySamples=new WeakMap();
function contactSamples(geometry){
  const cached=geometrySamples.get(geometry);
  if(cached)return cached;
  const p=geometry.getAttribute('position'),j=geometry.getAttribute('skinIndex'),w=geometry.getAttribute('skinWeight');
  if(!p||p.itemSize!==3||!j||!w)return null;
  const ids=[],samples=[],seen=new Set();
  const morph=Boolean(geometry.morphAttributes.position?.length);
  for(let n=0;n<p.count;n++){
    const row=[p.getX(n),p.getY(n),p.getZ(n),j.getX(n),j.getY(n),j.getZ(n),j.getW(n),
      w.getX(n),w.getY(n),w.getZ(n),w.getW(n)];
    // Morph targets can separate vertices with the same initial position/skin.
    if(!morph){
      const id=row.join(';');
      if(seen.has(id))continue;
      seen.add(id);samples.push(...row);
    }
    ids.push(n);
  }
  const plan={ids,samples:new Float64Array(samples),morph};
  geometrySamples.set(geometry,plan);return plan;
}

export function createThiefFloorContact(T, root){
  const sources=[],v=new T.Vector3(),u=new T.Vector3(),x=new T.Vector3(),m=new T.Matrix4();
  const bone=new T.Matrix4(),post=new T.Matrix4();
  root?.traverse(o=>{
    if(!o.isSkinnedMesh||!o.skeleton)return;
    const data=contactSamples(o.geometry);
    if(data?.ids.length)sources.push({o,data,matrices:new Float64Array(o.skeleton.bones.length*12)});
  });
  function clearance(floorAt){
    if(!sources.length)return null;
    root.updateWorldMatrix(true,true);
    let low=Infinity;
    for(const {o,data,matrices} of sources){
      if(data.morph){
        for(const n of data.ids){
          o.getVertexPosition(n,v).applyMatrix4(o.matrixWorld);
          const surface=floorAt(v.x,v.z);
          if(Number.isFinite(surface))low=Math.min(low,v.y-surface);
        }
        continue;
      }
      // Compose each bone's bind-space affine transform once per pose. Three
      // normally recomputes it for every nonzero influence on every vertex.
      const {bones,boneInverses}=o.skeleton;
      for(let j=0;j<bones.length;j++){
        bone.multiplyMatrices(bones[j].matrixWorld,boneInverses[j]).multiply(o.bindMatrix);
        const e=bone.elements,k=j*12;
        matrices[k]=e[0];matrices[k+1]=e[4];matrices[k+2]=e[8];matrices[k+3]=e[12];
        matrices[k+4]=e[1];matrices[k+5]=e[5];matrices[k+6]=e[9];matrices[k+7]=e[13];
        matrices[k+8]=e[2];matrices[k+9]=e[6];matrices[k+10]=e[10];matrices[k+11]=e[14];
      }
      const p=post.multiplyMatrices(o.matrixWorld,o.bindMatrixInverse).elements,a=data.samples;
      for(let n=0;n<a.length;n+=11){
        const vx=a[n],vy=a[n+1],vz=a[n+2];
        let sx=0,sy=0,sz=0;
        for(let i=0;i<4;i++){
          const w=a[n+7+i];if(w===0)continue;
          const k=a[n+3+i]*12;
          sx+=(matrices[k]*vx+matrices[k+1]*vy+matrices[k+2]*vz+matrices[k+3])*w;
          sy+=(matrices[k+4]*vx+matrices[k+5]*vy+matrices[k+6]*vz+matrices[k+7])*w;
          sz+=(matrices[k+8]*vx+matrices[k+9]*vy+matrices[k+10]*vz+matrices[k+11])*w;
        }
        const surface=floorAt(p[0]*sx+p[4]*sy+p[8]*sz+p[12],p[2]*sx+p[6]*sy+p[10]*sz+p[14]);
        if(Number.isFinite(surface))low=Math.min(low,p[1]*sx+p[5]*sy+p[9]*sz+p[13]-surface);
      }
    }
    return Number.isFinite(low)?low:null;
  }
  function correct(hip,floorAt,settle=1,skin=.011){
    const gap=clearance(floorAt);
    if(gap===null||!hip?.parent)return null;
    const by=gap<skin?skin-gap:(skin-gap)*Math.max(0,Math.min(1,settle));
    if(Math.abs(by)>.0001){
      hip.getWorldPosition(v);x.copy(v).y+=by;
      m.copy(hip.parent.matrixWorld).invert();
      hip.position.add(x.applyMatrix4(m).sub(u.copy(v).applyMatrix4(m)));
    }
    return {gap,by};
  }
  return {clearance,correct,sampled:sources.reduce((a,s)=>a+s.data.ids.length,0)};
}
