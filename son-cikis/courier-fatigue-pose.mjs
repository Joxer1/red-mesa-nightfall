// Fit palms using the real vertices skinned to the hands. The shipped low-poly
// courier has no finger bones, so a wrist-to-finger heuristic wouldn't touch.
export function fitCourierPalms(THREE,body,bones){
  const out={},ids=['leftHand','rightHand'],accum=Object.fromEntries(ids.map(k=>[k,{sum:new THREE.Vector3(),weight:0}]));
  body.updateWorldMatrix(true,true);
  body.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!mesh.skeleton||!mesh.getVertexPosition)return;
    const index=mesh.geometry.getAttribute('skinIndex'),weight=mesh.geometry.getAttribute('skinWeight');
    if(!index||!weight)return;
    const desired=Object.fromEntries(ids.map(k=>[k,mesh.skeleton.bones.indexOf(bones[k])]));
    const p=new THREE.Vector3();
    for(let i=0;i<index.count;i++){
      for(const k of ids){
        if(desired[k]<0)continue;
        let w=0;
        for(let slot=0;slot<4;slot++)if(index.getComponent(i,slot)===desired[k])w+=weight.getComponent(i,slot);
        if(w<.45)continue;
        mesh.getVertexPosition(i,p);
        mesh.localToWorld(p);bones[k].worldToLocal(p);
        accum[k].sum.addScaledVector(p,w);accum[k].weight+=w;
      }
    }
  });
  for(const k of ids){
    const a=accum[k];if(a.weight>0&&a.sum.lengthSq()>1e-9)out[k]=a.sum.divideScalar(a.weight);
  }
  return out;
}
export function createCourierFatiguePose(THREE,{solveArm,swingJoint}={}){
  const saved=new Map();
  const v1=new THREE.Vector3(),v2=new THREE.Vector3(),r=new THREE.Vector3(),f=new THREE.Vector3(),u=new THREE.Vector3(0,1,0);
  const q=new THREE.Quaternion();
  const get=(b,d)=>b?.getWorldPosition(d);
  function save(...bones){for(const bone of bones)if(bone&&!saved.has(bone))saved.set(bone,bone.quaternion.clone());}
  function restore(){
    for(const [bone,rotation] of saved)bone.quaternion.copy(rotation);
    saved.clear();
  }
  function apply(body,bones,{breath=0,wipe=0,sweep=0,back=0,lean=0,anger=0,attention=0,age=0,carrying=false,palms=null}={}){
    if(!body||!bones||!(lean||wipe||back||anger||breath))return null;
    const {head,neck,hips,spine,spine1}=bones;
    const rotate=(bone,x,y,z)=>{
      if(!bone)return;save(bone);if(x)bone.rotateX(x);if(y)bone.rotateY(y);if(z)bone.rotateZ(z);
    };
    rotate(spine,lean*.138+back*.056-breath*.063,0,back*.066);
    rotate(spine1,lean*.087+breath*.05,0,0);
    rotate(neck,wipe*.10-breath*.108,anger*.17*Math.sin(age*10),0);
    rotate(head,wipe*.07+back*.092-breath*.145+anger*.072*Math.sin(age*10),
      anger*(.29*Math.sin(age*7.2)+attention*.55),back*.065);
    body.updateWorldMatrix(true,true);
    if(carrying)return null; // Box keeps its real two-palm sleeve contact.
    body.getWorldQuaternion(q);r.set(1,0,0).applyQuaternion(q);f.set(0,0,1).applyQuaternion(q);
    const hand=(side,base,weight)=>{
      const arm=bones[side+'Arm'],fore=bones[side+'ForeArm'],wrist=bones[side+'Hand'],finger=bones[side+'Middle'];
      if(!arm||!fore||!wrist||!solveArm)return null;
      const sign=get(arm,v1).sub(get(hips,v2)??body.position).dot(r)<0?-1:1;
      const direction=new THREE.Vector3().addScaledVector(r,sign*(side==='right'?.064:.085))
        .addScaledVector(f,side==='right'?.029:-.032).addScaledVector(u,side==='right'?-.018:.012).normalize();
      const pivot=palms?.[side+'Hand'];
      const handPosition=wrist.getWorldPosition(v2);
      const length=pivot?wrist.localToWorld(pivot.clone()).distanceTo(handPosition):.074;
      const target=base.clone().addScaledVector(direction,length);
      const pole=side==='left'?new THREE.Vector3(sign,-.30,-.28):undefined;
      save(arm,fore,wrist);
      const w=solveArm(body,arm,fore,wrist,target,weight,sign,pole);
      if(w&&pivot){
        const from=wrist.localToWorld(pivot.clone()).sub(w);
        const to=base.clone().sub(w);
        if(from.lengthSq()>1e-8&&to.lengthSq()>1e-8){
          const rotation=new THREE.Quaternion().setFromUnitVectors(from.normalize(),to.normalize())
            .multiply(wrist.getWorldQuaternion(new THREE.Quaternion()));
          if(wrist.parent)rotation.premultiply(wrist.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
          wrist.quaternion.slerp(rotation,weight);
          wrist.updateWorldMatrix(true,true);
        }
      }else if(w&&finger&&swingJoint)swingJoint(wrist,finger,base,Math.min(.88,weight));
      return {contact:base,target,wrist:w?.clone(),palm:pivot?wrist.localToWorld(pivot.clone()):null};
    };
    let forehead=null,waist=null;
    if(wipe>.002&&head&&hips&&bones.rightArm){
      const side=get(bones.rightArm,v1).sub(get(hips,v2)).dot(r)<0?-1:1;
      const brow=get(head,new THREE.Vector3()).addScaledVector(u,.121).addScaledVector(f,.118)
        .addScaledVector(r,side*(.013+.103*sweep));
      forehead=hand('right',brow,wipe);
    }
    if(back>.002&&hips&&bones.leftArm){
      const side=get(bones.leftArm,v1).sub(get(hips,v2)).dot(r)<0?-1:1;
      const lumbar=get(hips,new THREE.Vector3()).addScaledVector(u,.156).addScaledVector(f,-.116)
        .addScaledVector(r,side*.059);
      waist=hand('left',lumbar,back);
    }
    return {forehead,waist};
  }
  return {apply,restore};
}
