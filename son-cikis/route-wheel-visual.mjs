// Route-driven cars use the actual visible travel and heading delta, not a
// random wheel animation. Visual only: no change to vehicle dynamics/colliders.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function createRouteWheelMotion(wheelbase=2.75){
  let before=null,steer=0,meters=0;
  return {
    reset(){before=null;steer=meters=0;},
    sample(x,z,yaw,dt,reset=false){
      const now={x,z,yaw};
      const d=before?Math.hypot(x-before.x,z-before.z):0;
      if(reset||!before||!Number.isFinite(d)||d>3.5||!Number.isFinite(yaw)){
        before=now;steer=meters=0;return {steer,meters};
      }
      const angle=Math.atan2(Math.sin(yaw-before.yaw),Math.cos(yaw-before.yaw));
      const mid=before.yaw+angle*.5;
      const forward=(x-before.x)*Math.sin(mid)+(z-before.z)*Math.cos(mid);
      const signed=d*Math.sign(forward);
      meters+=signed;
      // Avoid division by near zero and steering caused by tiny stopped jitter.
      const target=Math.abs(signed)>.003?clamp(Math.atan(wheelbase*angle/signed),-.63,.63):0;
      const blend=dt>0?1-Math.exp(-Math.min(dt,.16)*14):1;
      steer+=(target-steer)*blend;
      before=now;return {steer,meters};
    }
  };
}
// Every accepted node rotates around its authored hub. Rear hubs never yaw.
// Explicit wheel node naming avoids changing cabin steering wheels or props.
export function buildRouteWheelRig(T,model,radius=.33){
  const nodes=[],xAxis=new T.Vector3(1,0,0),yAxis=new T.Vector3(0,1,0);
  const yaw=new T.Quaternion(),spin=new T.Quaternion();
  model.traverse(node=>{
    const name=node.name;
    if(!/^wheel_(?:[1-4]|[fr][lr])$/i.test(name)&&!/^wheel-(?:front|back|rear)-(?:left|right)$/i.test(name))return;
    const front=/^wheel_\d$/.test(name)?node.position.z>0:/front|_f[lr]$/i.test(name);
    nodes.push({node,base:node.quaternion.clone(),front});
  });
  return {
    count:nodes.length,
    apply({steer=0,meters=0}={}){
      spin.setFromAxisAngle(xAxis,(meters/radius)%(Math.PI*2));
      for(const {node,base,front} of nodes){
        yaw.setFromAxisAngle(yAxis,front?steer:0);
        node.quaternion.copy(yaw).multiply(spin).multiply(base);
      }
    }
  };
}
