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

// Queue work by texture/mesh, not by an entire bus or officer. In r160
// compileAsync still does its program preparation synchronously on entry.
export function createArrivalWarmup({renderer,scene,camera,schedule,prepare=()=>{},primeDraw=()=>{},canRun=()=>true}={}){
  const seen=new WeakSet(),textures=new WeakSet(),drawn=new WeakSet(),compiled=new WeakMap(),queue=[],priority=[];
  let pending=false;
  const kick=()=>{
    if(pending||(!queue.length&&!priority.length))return;
    pending=true;schedule(run);
  };
  function enqueue(job,urgent=false){(urgent?priority:queue).push(job);kick();}
  function build(obj,urgent){
    const meshes=new Set(),uploads=[];
    obj.traverse(node=>{
      const materials=Array.isArray(node.material)?node.material:node.material?[node.material]:[];
      if(materials.length)meshes.add(typeof node.traverse==='function'?node:obj);
      for(const material of materials)for(const value of Object.values(material)){
        if(!value?.isTexture||textures.has(value))continue;
        textures.add(value);uploads.push(value);
      }
    });
    // Move geometry before compiler jobs: a busy game can otherwise reach
    // the vehicle while all real first-draw uploads are still at queue tail.
    for(const mesh of meshes)if(urgent&&mesh.isMesh&&mesh.geometry&&!drawn.has(mesh.geometry)){
      drawn.add(mesh.geometry);enqueue(()=>primeDraw(mesh),urgent);
    }
    for(const value of uploads)enqueue(()=>renderer.initTexture?.(value),urgent);
    for(const mesh of meshes){
      enqueue(()=>{
        // Cloned cabin/scenery meshes often share both the geometry and
        // material. They only need one program push per draw type.
        const material=mesh.material,key=mesh.geometry;
        if(key?.isBufferGeometry&&material&&!Array.isArray(material)){
          let variants=compiled.get(key);
          if(!variants){variants=new WeakMap();compiled.set(key,variants);}
          const type=1<<(Number(Boolean(mesh.isSkinnedMesh))|Number(Boolean(mesh.isInstancedMesh))*2|Number(Boolean(mesh.receiveShadow))*4);
          const flags=variants.get(material)||0;
          if(flags&type)return;
          variants.set(material,flags|type);
        }
        prepare();
        const item=mesh===obj||!mesh.children?.length?mesh:Object.assign(Object.create(mesh),{children:[]});
        // We don't need a ready notification here. compileAsync adds a
        // polling timer per mesh even though prepare/link is the same.
        if(renderer.compile)renderer.compile(item,camera,scene);
        else void Promise.resolve(renderer.compileAsync?.(item,camera,scene)).catch(()=>{});
      });
    }
  }
  function run(deadline){
    if(!canRun(deadline)){
      pending=false;kick();return;
    }
    const start=performance.now();
    let work=0;
    do{
      const job=priority.shift()??queue.shift();
      if(!job)break;
      try{job();}catch{}
      work++;
      // Only use genuine spare time. A forced callback or setTimeout
      // fallback performs one operation, even during heavy rendering.
    }while(work<4&&deadline?.didTimeout===false&&deadline.timeRemaining()>2&&performance.now()-start<3.7);
    pending=false;kick();
  }
  return function warm(obj,{urgent=false}={}){
    if(!obj||seen.has(obj)||!renderer||!schedule)return;
    seen.add(obj);enqueue(()=>build(obj,urgent),urgent);
  };
}

// Program preparation alone does not upload vertex/index buffers. A neutral
// offscreen draw does it ahead of the event, without rendering the whole
// street, drawing into the user's frame, or moving/posing the game actor.
export function createArrivalDrawPrimer(T,renderer){
  let scene,camera,target,material;
  return function primeDraw(mesh){
    if(!mesh?.geometry||mesh.isInstancedMesh||!renderer?.setRenderTarget)return;
    if(!target){
      scene=new T.Scene();
      camera=new T.PerspectiveCamera(52,1,.01,50);
      target=new T.WebGLRenderTarget(2,2,{depthBuffer:false,stencilBuffer:false});
      material=new T.MeshBasicMaterial({color:0xffffff,fog:false,toneMapped:false});
    }
    const ghost=mesh.clone(false);
    ghost.material=material;ghost.visible=true;ghost.frustumCulled=false;ghost.layers.set(0);
    ghost.position.set(0,0,-3);ghost.castShadow=ghost.receiveShadow=false;
    const previous=renderer.getRenderTarget();
    const face=renderer.getActiveCubeFace?.()??0,mip=renderer.getActiveMipmapLevel?.()??0;
    scene.add(ghost);
    try{
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
    }finally{
      ghost.removeFromParent();
      renderer.setRenderTarget(previous,face,mip);
    }
  };
}
