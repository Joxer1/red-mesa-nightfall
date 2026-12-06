// Measure the rendered foot/body/head contacts instead of estimating skin
// with guessed radii around joint centers. Pose corrections change only the
// anatomical hip translation, so the authored roll/cuff and silhouettes stay.
export function createThiefFloorContact(T, root){
  const sources=[],v=new T.Vector3(),u=new T.Vector3(),x=new T.Vector3(),m=new T.Matrix4();
  root?.traverse(o=>{
    const p=o.geometry?.getAttribute('position');
    if(!o.isSkinnedMesh||!p||p.itemSize!==3)return;
    const j=o.geometry.getAttribute('skinIndex'),w=o.geometry.getAttribute('skinWeight');
    if(!j||!w)return;
    const seen=new Set(),samples=[];
    for(let n=0;n<p.count;n++){
      const id=[p.getX(n),p.getY(n),p.getZ(n),j.getX(n),j.getY(n),j.getZ(n),j.getW(n),
        w.getX(n),w.getY(n),w.getZ(n),w.getW(n)].join(';');
      if(seen.has(id))continue;
      seen.add(id);samples.push(n);
    }
    if(samples.length)sources.push({o,samples});
  });
  function clearance(floorAt){
    if(!sources.length)return null;
    root.updateWorldMatrix(true,true);
    let low=Infinity;
    for(const {o,samples} of sources){
      for(const n of samples){
        o.getVertexPosition(n,v).applyMatrix4(o.matrixWorld);
        const surface=floorAt(v.x,v.z);
        if(Number.isFinite(surface))low=Math.min(low,v.y-surface);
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
  return {clearance,correct,sampled:sources.reduce((a,s)=>a+s.samples.length,0)};
}
