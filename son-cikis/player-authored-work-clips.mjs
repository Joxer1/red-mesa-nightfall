// Remaining player library motions, authored against the selected rig's own
// segment lengths. Fixtures can subsequently constrain wrists/boots to real
// knobs and upholstery, without using a foreign animation as the base layer.
const key=name=>String(name).toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[^a-z0-9]/g,'');
const joints=['hips','spine','spine1','spine2','neck','head',
  ...['left','right'].flatMap(s=>['upleg','leg','foot','toebase','shoulder','arm','forearm','hand'].map(k=>s+k))];
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
const defs={sit:{duration:2.65},sit_desk:{duration:2.90},carry:{duration:1.92},wave:{duration:1.78}};
export function buildPlayerWorkClips(T,actor){
  const b={};actor.traverse(n=>{if(n.isBone)b[key(n.name)]=n;});
  if(joints.some(n=>!b[n]))return [];
  const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),q=()=>new T.Quaternion(),world=n=>b[n].getWorldPosition(v());
  const X=v(1,0,0),Y=v(0,1,0),Z=v(0,0,1),TAU=2*Math.PI;
  actor.updateWorldMatrix(true,true);
  const rest=Object.fromEntries(joints.map(k=>[k,{p:b[k].position.clone(),q:b[k].quaternion.clone(),wq:b[k].getWorldQuaternion(q())}]));
  const origin=actor.getWorldPosition(v()),hip0=world('hips'),feet0=['leftfoot','rightfoot'].map(world);
  const rotate=(name,axis,a)=>b[name].quaternion.multiply(q().setFromAxisAngle(axis,a));
  const reset=()=>{for(const n of joints){b[n].position.copy(rest[n].p);b[n].quaternion.copy(rest[n].q);}actor.updateWorldMatrix(true,true);};
  const aim=(base,child,target)=>{
    const start=base.getWorldPosition(v()),from=child.getWorldPosition(v()).sub(start),to=target.clone().sub(start);
    if(from.lengthSq()*to.lengthSq()<1e-10)return;
    base.quaternion.copy(q().setFromUnitVectors(from.normalize(),to.normalize()).multiply(base.getWorldQuaternion(q()))
      .premultiply(base.parent.getWorldQuaternion(q()).invert()));
    base.updateWorldMatrix(true,true);
  };
  const limb=(upper,lower,end,target,pole)=>{
    const a=b[upper],k=b[lower],d=b[end],from=a.getWorldPosition(v());
    const mid=k.getWorldPosition(v()),point=d.getWorldPosition(v()),axis=target.clone().sub(from),length=axis.length();
    const l=from.distanceTo(mid),r=mid.distanceTo(point);
    if(length<.001||l<.001||r<.001)return;
    axis.multiplyScalar(1/length);
    const reach=Math.max(Math.abs(l-r)+.003,Math.min(l+r-.006,length));
    pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    const along=(l*l-r*r+reach*reach)/(2*reach);
    aim(a,k,from.clone().addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,l*l-along*along))));
    aim(k,d,from.clone().addScaledVector(axis,reach));
  };
  function frame(mode,t){
    reset();
    const swing=Math.sin(TAU*t),sit=mode.startsWith('sit'),desk=mode==='sit_desk';
    const breath=.008*swing;
    let hip=hip0.clone().add(v(0,breath*.30,0));
    if(sit)hip=origin.clone().add(v(0,(desk?.687:.674)+breath*.18,-.061));
    else if(mode==='carry')hip.y-=.018+.004*swing;
    b.hips.position.copy(b.hips.parent.worldToLocal(hip));
    rotate('spine',X,(sit?.104:mode==='carry'?.047:.019)+breath);
    rotate('spine1',X,sit?.040:.02);
    rotate('neck',X,sit?-.095:mode==='carry'?.025:0);
    rotate('head',Y,.018*swing);
    actor.updateWorldMatrix(true,true);
    const wave=smooth(t/.26)*(1-smooth((t-.73)/.27));
    for(const [i,side] of ['left','right'].entries()){
      const sign=i?-1:1;
      const foot=sit?origin.clone().add(v(sign*.13,.104,.265+(i?.049:0))):feet0[i].clone();
      limb(side+'upleg',side+'leg',side+'foot',foot,v(sign*.12,0,1));
      b[side+'foot'].quaternion.copy(rest[side+'foot'].wq).premultiply(b[side+'foot'].parent.getWorldQuaternion(q()).invert());
      b[side+'foot'].updateWorldMatrix(true,true);
      let hand=hip.clone().add(v(sign*.21,-.18,.09)),pole=v(sign,-.25,.10);
      if(sit)hand=origin.clone().add(v(sign*(desk?.185:.158),desk?.88:.754,desk?.417:.256));
      if(mode==='carry')hand=hip.clone().add(v(sign*.233,.192+breath,.414));
      if(mode==='wave'&&side==='right'){
        hand.lerp(origin.clone().add(v(-.44+.062*Math.sin(TAU*3*t),1.53+.052*Math.cos(TAU*3*t),.22)),wave);
        pole=v(-1,-.58,.20);
      }
      limb(side+'arm',side+'forearm',side+'hand',hand,pole);
      rotate(side+'hand',Z,mode==='wave'&&side==='right'?wave*.47*Math.sin(TAU*3*t):sign*.071);
    }
  }
  const out=[];
  try{
    for(const [name,{duration}] of Object.entries(defs)){
      const times=[],positions=[],body=Object.fromEntries(joints.map(n=>[n,[]]));
      const samples=name==='wave'?42:30;
      for(let i=0;i<=samples;i++){
        const t=i/samples;times.push(duration*t);frame(name,t);
        positions.push(...b.hips.position.toArray());for(const n of joints)body[n].push(...b[n].quaternion.toArray());
      }
      out.push(new T.AnimationClip(name,duration,[new T.VectorKeyframeTrack(b.hips.name+'.position',times,positions),
        ...joints.map(n=>new T.QuaternionKeyframeTrack(b[n].name+'.quaternion',times,body[n]))]));
    }
  }finally{reset();}
  return out;
}
