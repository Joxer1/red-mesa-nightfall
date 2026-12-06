import {firstPersonHandData} from './first-person-hand.mjs?v=mop-wrap1';

const DIGITS=['index','middle','ring','pinky','thumb'];
const axes=['getX','getY','getZ','getW'];
const modes=['open','grip','fist','tap','scanner','flashlight','mop'];
const norm=name=>String(name||'').toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[^a-z0-9]/g,'');

// The camera has its own hand/arm animation space. Preserve every existing
// prop transform and retarget the selected player's weighted mesh onto the
// same five finger guide curves driving the original physical contacts.
export function createQuaterniusInteractionLimbs(T,scene,{sleeveHeight=.62}={}){
  if(!scene?.userData.quaterniusPlayerMesh)return null;
  scene.updateWorldMatrix(true,true);
  const bones=new Map(),meshes=[];
  scene.traverse(o=>{if(o.isBone)bones.set(norm(o.name),o);if(o.isSkinnedMesh)meshes.push(o);});
  const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
  const world=b=>b.getWorldPosition(v());
  const rigs={};
  for(const side of ['left','right']){
    const cap=side==='left'?'L':'R',sign=side==='left'?1:-1;
    const wrist=bones.get(side+'hand'),elbow=bones.get(side+'forearm'),shoulder=bones.get(side+'arm');
    const digits=DIGITS.map(d=>[1,2,3,4].map(i=>bones.get(side+'hand'+d+i)));
    const mesh=meshes.find(m=>m.userData.quaterniusPart==='hand_'+cap);
    const arms=meshes.filter(m=>m.userData.quaterniusPart==='arm_'+cap);
    if(!mesh||!arms.length||!wrist||!elbow||!shoulder||digits.some(ds=>ds.some(b=>!b)))return null;
    const center=world(wrist),base=digits.slice(0,4).reduce((a,d)=>a.add(world(d[0])),v()).multiplyScalar(.25);
    const z=center.clone().sub(base).normalize();
    const x=world(digits[0][0]).sub(world(digits[3][0])).multiplyScalar(sign);
    x.addScaledVector(z,-x.dot(z)).normalize();
    const y=z.clone().cross(x).normalize();
    const scale=T.MathUtils.clamp(.078/center.distanceTo(base),.75,1.45);
    const wristSpace=new T.Matrix4().makeBasis(x,y,z).setPosition(center).invert()
      .premultiply(new T.Matrix4().makeScale(scale,scale,scale));
    const bind=digits.map(ds=>ds.map(b=>world(b).applyMatrix4(wristSpace)));
    const roles=new Map();
    digits.forEach((ds,d)=>ds.forEach((j,i)=>roles.set(j,[d,Math.min(2,i)])));
    const read=(m,i,p)=>m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld);
    const attr=mesh.geometry.attributes,p=v();
    const points=[],weights=[],tips=[];
    for(let i=0;i<attr.position.count;i++){
      points.push(read(mesh,i,p).clone().applyMatrix4(wristSpace));
      const row=[];
      for(let k=0;k<attr.skinIndex.itemSize;k++){
        const w=attr.skinWeight[axes[k]](i),bone=mesh.skeleton.bones[attr.skinIndex[axes[k]](i)];
        if(w>0)row.push({role:roles.get(bone),w});
      }
      weights.push(row);
      // Select only the actual distal index envelope. The folded knuckles
      // of other digits must not become monitor/garage contact points.
      if(row.some(r=>r.role?.[0]===0&&r.role?.[1]===2&&r.w>.42))tips.push(i);
    }
    const armY=center.clone().sub(world(shoulder)).normalize();
    const armX=x.clone().addScaledVector(armY,-x.dot(armY)).normalize();
    const armZ=armX.clone().cross(armY).normalize();
    const armSpace=new T.Matrix4().makeBasis(armX,armY,armZ).setPosition(center).invert();
    rigs[side]={mesh,arms,points,weights,tips,bind,armSpace,read,scale,
      targetArmLength:center.distanceTo(world(shoulder))};
  }

  function handPoints(rig,side,mode,press){
    const paths=firstPersonHandData(side,mode,press).paths;
    const transforms=rig.bind.map((src,d)=>{
      const path=paths[d+1],n=path.length-1;
      const dst=[0,Math.round(n*.32),Math.round(n*.68),n].map(i=>v(...path[i].slice(0,3)));
      return src.slice(0,3).map((origin,i)=>{
        const from=src[i+1].clone().sub(origin),to=dst[i+1].clone().sub(dst[i]);
        const extent=from.length(),next=to.length(),direction=from.normalize();
        return {origin,goal:dst[i],direction,ratio:T.MathUtils.clamp(next/Math.max(.0001,extent),.50,1.85),
          rotation:new T.Quaternion().setFromUnitVectors(direction,to.normalize())};
      });
    });
    // Keep the wrist stationary. Very near the knuckles lightly spread the
    // palm into the authored grip so different models don't leave a web gap.
    const width=mode==='scanner'?.91:mode==='mop'?.94:1;
    const scratch=v(),result=[];
    for(const [i,point] of rig.points.entries()){
      const out=v();let total=0;
      for(const {role,w} of rig.weights[i]){
        if(role){
          const {origin,goal,direction,ratio,rotation}=transforms[role[0]][role[1]];
          scratch.copy(point).sub(origin);
          scratch.addScaledVector(direction,scratch.dot(direction)*(ratio-1)).applyQuaternion(rotation).add(goal);
        }else{
          scratch.copy(point);
          const spread=T.MathUtils.smoothstep(-scratch.z,.005,.08);scratch.x*=1+(width-1)*spread;
        }
        out.addScaledVector(scratch,w);total+=w;
      }
      result.push(total>.001?out.multiplyScalar(1/total):point.clone());
    }
    return result;
  }
  function staticGeometry(source,points){
    const g=source.clone();
    g.deleteAttribute('skinIndex');g.deleteAttribute('skinWeight');g.morphAttributes={};
    g.setAttribute('position',new T.Float32BufferAttribute(points.flatMap(p=>p.toArray()),3));
    g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
    g.userData.avatarSharedLimb=true;
    return g;
  }
  const hands=new Map(),sleeves={};
  function hand(side,mode){
    const rig=rigs[side];if(!rig||!modes.includes(mode))return null;
    const key=side+':'+mode;
    if(!hands.has(key)){
      const points=handPoints(rig,side,mode,0);
      const geo=staticGeometry(rig.mesh.geometry,points);
      if(mode==='scanner'||mode==='flashlight'){
        const pressed=staticGeometry(rig.mesh.geometry,handPoints(rig,side,mode,1));
        geo.morphTargetsRelative=false;
        geo.morphAttributes.position=[pressed.attributes.position];
        geo.morphAttributes.normal=[pressed.attributes.normal];
        pressed.dispose();
        geo.computeBoundingSphere();
      }
      const data={quaterniusHand:true};
      if(mode==='tap'){
        const guide=firstPersonHandData(side,mode).paths[1];
        const axis=v(...guide.at(-1).slice(0,3)).sub(v(...guide[0].slice(0,3))).normalize();
        const pads=rig.tips.map(i=>points[i]).sort((a,b)=>b.dot(axis)-a.dot(axis));
        if(!pads.length)throw Error('Missing avatar index pad');
        data.contactTip=pads[0].clone();data.indexAxis=axis;
        data.padSurface=pads.filter(p=>p.dot(axis)>=pads[0].dot(axis)-.024);
      }
      hands.set(key,{geo,data});
    }
    const {geo,data}=hands.get(key);
    const instance=new T.Mesh(geo,rig.mesh.material);
    instance.userData={...data};instance.name='Quaternius '+side+' '+mode+' • hand';
    instance.frustumCulled=false;instance.castShadow=false;instance.receiveShadow=false;
    return instance;
  }
  function sleeve(side){
    const rig=rigs[side];if(!rig)return null;
    if(!sleeves[side]){
      const parts=rig.arms.map(mesh=>{
        const points=[],p=v();
        for(let i=0;i<mesh.geometry.attributes.position.count;i++){
          rig.read(mesh,i,p).applyMatrix4(rig.armSpace);
          // Represent the real elbow-to-wrist silhouette in the existing
          // +Y shoulder/wrist controller; the outer few mm meet the cuff.
          p.y=p.y/rig.targetArmLength*(sleeveHeight-.026)+sleeveHeight/2;
          p.x*=rig.scale;p.z*=rig.scale;points.push(p.clone());
        }
        return {geo:staticGeometry(mesh.geometry,points),material:mesh.material};
      });
      sleeves[side]=parts;
    }
    const root=new T.Mesh(sleeves[side][0].geo,sleeves[side][0].material);
    root.geometry.parameters={height:sleeveHeight};
    for(const part of sleeves[side].slice(1)){
      const child=new T.Mesh(part.geo,part.material);child.castShadow=false;child.receiveShadow=false;root.add(child);
    }
    root.userData.quaterniusSleeve=true;root.name='Quaternius '+side+' • sleeve';
    root.castShadow=false;root.receiveShadow=false;
    return root;
  }
  return {hand,sleeve};
}
