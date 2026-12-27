// Cosmetic feedback only: it never changes hit detection, player input, health or movement.
export const IMPACT_MS=520;
const clamp=n=>Math.max(0,Math.min(1,n));
export function trafficImpactFrame(age,reduced=false){
  if(!Number.isFinite(age)||age<0||age>=IMPACT_MS)return null;
  const t=age/IMPACT_MS,fade=(1-t)**2;
  return {fade,ring:.24+1.02*t,sparks:.16+1.03*t,flash:.65*fade,
    shake:reduced?0:.037*fade*Math.sin(age*.071),
    tilt:reduced?0:.028*fade*Math.cos(age*.049)};
}
export function createTrafficImpactFeedback(T,scene,{reduced=()=>false,documentRef=globalThis.document}={}){
  const pool=[],active=[];
  let localAt=-Infinity,localYaw=0,screen=null,screenMotion=null,ringGeo=null,sparkGeo=null;
  function make(){
    ringGeo??=new T.RingGeometry(.76,1,22);
    sparkGeo??=new T.OctahedronGeometry(1);
    const root=new T.Group();root.name='Traffic contact burst';root.visible=false;
    const ring=new T.Mesh(ringGeo,new T.MeshBasicMaterial({color:0xffd58a,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false}));
    ring.renderOrder=34;root.add(ring);
    const sparks=Array.from({length:6},(_,i)=>{
      const o=new T.Mesh(sparkGeo,new T.MeshBasicMaterial({color:i%2?0xffa145:0xfff0bc,transparent:true,depthWrite:false,toneMapped:false}));
      o.renderOrder=35;root.add(o);return o;
    });
    scene.add(root);return {root,ring,sparks,at:0,yaw:0};
  }
  function release(e){e.root.visible=false;active.splice(active.indexOf(e),1);pool.push(e);}
  function pulse(pos,yaw,at,local=false){
    if(!pos||![pos.x,pos.y,pos.z,yaw,at].every(Number.isFinite))return;
    if(active.length>=3)release(active[0]);
    const e=pool.pop()||make();e.at=at;e.yaw=yaw;e.root.position.set(pos.x,pos.y+1,pos.z);e.root.visible=true;
    active.push(e);
    if(local){localAt=at;localYaw=yaw;
      if(!screen&&documentRef?.body){
        screen=documentRef.createElement('div');screen.id='traffic-impact-feedback';screen.setAttribute('aria-hidden','true');
        screen.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:23;opacity:0;background:radial-gradient(ellipse at center,transparent 30%,rgba(197,72,32,.45) 78%,rgba(255,168,77,.7) 100%)';
        documentRef.body.appendChild(screen);
      }
      if(screen?.animate){
        screenMotion?.cancel();
        const age=performance.now()-at,f=trafficImpactFrame(Math.max(0,age),reduced());
        if(f)screenMotion=screen.animate([{opacity:f.flash*(reduced()?.45:1)},{opacity:0}],{duration:Math.max(1,IMPACT_MS-age),easing:"ease-out"});
      }
    }
  }
  function tick(now){
    for(const e of [...active]){
      const f=trafficImpactFrame(now-e.at,reduced());
      if(!f){release(e);continue;}
      e.ring.rotation.set(-.17,e.yaw,0);e.ring.scale.setScalar(f.ring);e.ring.material.opacity=f.fade*.75;
      e.sparks.forEach((s,i)=>{
        const a=i*Math.PI/3,rad=f.sparks;
        s.position.set(Math.sin(a)*rad*Math.cos(e.yaw),Math.cos(a)*rad, -Math.sin(a)*rad*Math.sin(e.yaw));
        s.scale.set(.035,.12*(.4+f.fade),.035);s.rotation.z=-a;s.material.opacity=f.fade;
      });
    }
    if(screen&&localAt!==-Infinity){
      const f=trafficImpactFrame(now-localAt,reduced());
      if(!screenMotion)screen.style.opacity=String((f?.flash??0)*(reduced()?.45:1));
      if(!f){localAt=-Infinity;screenMotion=null;}
    }
  }
  function camera(view,now){
    const f=trafficImpactFrame(now-localAt,reduced());
    if(!f||(!f.shake&&!f.tilt))return null;
    const q=view.quaternion.clone();view.rotateX(f.shake);view.rotateZ(f.tilt*Math.sign(Math.sin(localYaw)||1));
    return ()=>view.quaternion.copy(q);
  }
  function clear(){for(const e of [...active])release(e);localAt=-Infinity;screenMotion?.cancel();screenMotion=null;if(screen)screen.style.opacity='0';}
  return {pulse,tick,camera,clear,get count(){return active.length;}};
}
