// The vehicle mesh can appear/disappear; avoid changing the scene's light
// count. Three includes light counts in every lit-material shader cache key.
export function createVehicleLampRig(T,body){
  const root=new T.Group();
  root.name=body.name+' (stable light slots)';
  body.parent.add(root);
  const slots=[];
  function add(light,power=light.intensity){
    light.intensity=0;
    light.visible=true;
    slots.push({light,power});
    root.add(light);
    if(light.target)root.add(light.target);
    return light;
  }
  function update(enabled,powers){
    for(let i=0;i<slots.length;i++){
      const {light,power}=slots[i];
      light.intensity=enabled?(powers?.[i]??power):0;
    }
    if(enabled){
      root.position.copy(body.position);
      root.quaternion.copy(body.quaternion);
      root.scale.copy(body.scale);
    }
  }
  return {add,update,root};
}

// Preserve the authored Catmull–Rom route and arc-length speed profile.
// Sample once at map setup, not on a call/board button or room packet.
export function bakeVehicleRoute(T,curve,samples=256){
  const count=Math.max(4,Math.trunc(samples));
  const track=new Float64Array((count+1)*4);
  const p=new T.Vector3(),d=new T.Vector3();
  for(let i=0;i<=count;i++){
    const t=i/count;curve.getPointAt(t,p);
    curve.getTangentAt(Math.min(.998,Math.max(.002,t)),d);
    track.set([p.x,p.y,p.z,Math.atan2(d.x,d.z)],i*4);
  }
  return {
    sample(progress,position){
      const t=Math.min(1,Math.max(0,progress))*count,i=Math.min(count-1,Math.floor(t)),f=t-i,k=i*4,j=k+4;
      position.set(
        track[k]+(track[j]-track[k])*f,
        track[k+1]+(track[j+1]-track[k+1])*f,
        track[k+2]+(track[j+2]-track[k+2])*f
      );
      const heading=track[j+3]-track[k+3];
      return track[k+3]+Math.atan2(Math.sin(heading),Math.cos(heading))*f;
    }
  };
}

// Warm a vehicle and its textures in idle slices, using the actual world as
// the target, so the shader keys match the gameplay scene's active lights.
export function createArrivalWarmup({renderer,scene,camera,schedule,prepare=()=>{}}={}){
  const seen=new WeakSet(),textures=new WeakSet(),queue=[];
  let pending=false;
  const kick=()=>{
    if(pending||!queue.length)return;
    pending=true;schedule(run);
  };
  function run(){
    const obj=queue.shift();
    if(!obj){pending=false;return;}
    try{
      prepare();
      obj.traverse(node=>{
        const list=Array.isArray(node.material)?node.material:node.material?[node.material]:[];
        for(const material of list)for(const value of Object.values(material)){
          if(!value?.isTexture||textures.has(value))continue;
          try{renderer.initTexture?.(value);textures.add(value);}catch{}
        }
      });
      const compilation=renderer.compileAsync?renderer.compileAsync(obj,camera,scene):renderer.compile?.(obj,camera,scene);
      void Promise.resolve(compilation).catch(()=>{});
    }catch{}
    // Do not await driver compile or schedule repeatedly inside the same slice.
    pending=false;kick();
  }
  return function warm(obj){
    if(!obj||seen.has(obj)||!renderer||!schedule)return;
    seen.add(obj);queue.push(obj);kick();
  };
}
