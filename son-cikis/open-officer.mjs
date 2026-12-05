// Visible sleeve joints for J-Toastie's animated low-poly officer.
// Keep the licensed original animation bindings; the real gloves are
// positioned from a fixed-length sleeve chain after each mixer sample.
export function createOpenOfficer(T,source,cloneCharacter){
  const instance=cloneCharacter(source);
  instance.scale.setScalar(.88);
  const named={};
  instance.traverse(o=>{if(o.isBone)named[o.name.toLowerCase().replace(/[^a-z0-9]/g,'')]=o;});
  if(!named.core||!named.body||!named.head||!named.handl||!named.handr)return null;
  instance.updateWorldMatrix(true,true);
  const contactBones={hips:named.core,spine1:named.body,head:named.head};
  const world=new T.Vector3(),elbow=new T.Vector3(),wrist=new T.Vector3(),shoulder=new T.Vector3();
  const ray=new T.Vector3(),pole=new T.Vector3(),direction=new T.Vector3(),y=new T.Vector3(0,1,0);
  const sleeveMaterial=new T.MeshStandardMaterial({color:0x294877,roughness:.87,flatShading:true});
  const trim=new T.MeshStandardMaterial({color:0x203654,roughness:.87,flatShading:true});
  const upperGeo=new T.CylinderGeometry(.084,.101,1,7),lowerGeo=new T.CylinderGeometry(.065,.083,1,7);
  function makeArm(key,sign,actual){
    const anchor=named.body.worldToLocal(instance.localToWorld(new T.Vector3(sign*.225,.733,.03)));
    const upper=new T.Bone(),fore=new T.Bone(),hand=new T.Bone();
    upper.name='SceneSleeve_'+key;fore.name='SceneElbow_'+key;hand.name='SceneWrist_'+key;
    instance.add(upper);upper.add(fore);fore.add(hand);
    contactBones[key+'arm']=upper;contactBones[key+'forearm']=fore;contactBones[key+'hand']=hand;
    const sleeve1=new T.Mesh(upperGeo,sleeveMaterial),sleeve2=new T.Mesh(lowerGeo,sleeveMaterial);
    const edge=new T.Mesh(lowerGeo,trim);
    for(const mesh of [sleeve1,sleeve2,edge]){mesh.castShadow=true;instance.add(mesh);}
    return {anchor,sign,actual,upper,fore,hand,sleeve1,sleeve2,edge,pose:new T.Vector3()};
  }
  const arms=[makeArm('left',-1,named.handl),makeArm('right',1,named.handr)];
  function local(o,out){return instance.worldToLocal(o.getWorldPosition(out));}
  function segment(m,a,b,pad){
    direction.subVectors(b,a);const len=direction.length();
    m.position.copy(a).lerp(b,.5);m.scale.y=len+pad;
    if(len>1e-7)m.quaternion.setFromUnitVectors(y,direction.multiplyScalar(1/len));
  }
  function begin(){
    instance.updateWorldMatrix(true,true);
    for(const a of arms){
      a.pose.copy(a.actual.position);
      shoulder.copy(a.anchor);instance.worldToLocal(named.body.localToWorld(shoulder));
      local(a.actual,wrist);ray.subVectors(wrist,shoulder);
      const len=ray.length();
      if(len<.00001)ray.set(a.sign,-.6,.05).normalize();else ray.multiplyScalar(1/len);
      const l1=.285,l2=.275,reach=T.MathUtils.clamp(len,.035,l1+l2-.006);
      wrist.copy(shoulder).addScaledVector(ray,reach);
      pole.set(a.sign,-.6,.16);pole.addScaledVector(ray,-pole.dot(ray));
      if(pole.lengthSq()<1e-6){pole.set(0,0,1);pole.addScaledVector(ray,-pole.dot(ray));}
      pole.normalize();
      const along=(l1*l1+reach*reach-l2*l2)/(2*reach);
      elbow.copy(shoulder).addScaledVector(ray,along).addScaledVector(pole,Math.sqrt(Math.max(0,l1*l1-along*along)));
      a.upper.position.copy(shoulder);a.upper.quaternion.identity();
      a.fore.position.copy(elbow).sub(shoulder);a.fore.quaternion.identity();
      a.hand.position.copy(wrist).sub(elbow);a.hand.quaternion.identity();
    }
  }
  function finish(){
    instance.updateWorldMatrix(true,true);
    for(const a of arms){
      local(a.upper,shoulder);local(a.fore,elbow);local(a.hand,wrist);
      segment(a.sleeve1,shoulder,elbow,.030);segment(a.sleeve2,elbow,wrist,.018);
      pole.copy(elbow).lerp(wrist,.81);segment(a.edge,pole,wrist,.010);
      a.actual.position.copy(a.actual.parent.worldToLocal(instance.localToWorld(world.copy(wrist))));
      a.actual.updateMatrixWorld(true);
    }
  }
  function offsetShoulders(delta){
    const origin=instance.getWorldPosition(new T.Vector3());
    const localDelta=instance.worldToLocal(origin.clone().add(delta)).sub(instance.worldToLocal(origin));
    for(const a of arms)a.upper.position.add(localDelta);
    instance.updateWorldMatrix(true,true);
  }
  function restore(){for(const a of arms)a.actual.position.copy(a.pose);}
  function dispose(){upperGeo.dispose();lowerGeo.dispose();sleeveMaterial.dispose();trim.dispose();}
  begin();finish();
  return {instance,source,contactBones,begin,finish,restore,offsetShoulders,dispose};
}
