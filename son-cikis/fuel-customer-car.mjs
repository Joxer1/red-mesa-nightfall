import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
// An original low-poly visitor car with a real opening at the driver's side.
// No glass covers the driver when the window rolls down at the pump.
export function createFuelCustomerCar(T){
  const root=new T.Group();root.name='Customer car with open driver window';
  const tone=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.78,flatShading:true,...extra});
  const paint=tone(0x547c7a),rubber=tone(0x21272c),rim=tone(0x8e9b9e),seat=tone(0x354751);
  const skin=tone(0xbd8b6c),hair=tone(0x30282a),coat=tone(0xb17b4a);
  const glass=tone(0x7caaba,{transparent:true,opacity:.30,depthWrite:false});
  const headlight=new T.MeshBasicMaterial({color:0xffebbb}),red=new T.MeshBasicMaterial({color:0xc74738});
  function box(parent,x,y,z,w,h,d,mat,rx=0){
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.rotation.x=rx;parent.add(m);return m;
  }
  box(root,0,.62,0,1.86,.55,4.25,paint);
  box(root,0,.84,1.46,1.64,.18,1.3,paint);
  box(root,0,.81,-1.57,1.66,.17,1.15,paint);
  box(root,0,.46,2.13,1.70,.12,.13,rim);box(root,0,.46,-2.13,1.70,.12,.13,rim);
  box(root,0,1.52,-.05,1.63,.095,1.68,paint);
  for(const x of [-.79,.79]){
    box(root,x,1.19,.79,.065,.67,.068,paint,.24);
    box(root,x,1.18,-.91,.072,.67,.085,paint,-.18);
    box(root,x,1.17,-.24,.062,.62,.055,paint);
  }
  for(const x of [-1,1])for(const z of [-1.39,1.37]){
    const tire=new T.Mesh(new T.CylinderGeometry(.31,.31,.23,12),rubber);
    tire.rotation.z=Math.PI*.5;tire.position.set(x*.89,.33,z);root.add(tire);
    const hub=new T.Mesh(new T.CylinderGeometry(.155,.155,.026,8),rim);
    hub.rotation.z=Math.PI*.5;hub.position.set(x*1.017,.33,z);root.add(hub);
  }
  for(const x of [-.65,.65]){
    box(root,x,.72,2.135,.35,.14,.035,headlight);
    box(root,x,.69,-2.137,.32,.11,.04,red);
  }
  box(root,0,1.19,.82,1.52,.60,.032,glass,.24);
  box(root,0,1.17,-.93,1.50,.58,.030,glass,-.18);
  box(root,.80,1.17,-.05,.036,.56,1.60,glass);
  box(root,-.80,1.17,-.59,.04,.55,.62,glass);
  const driverGlass=box(root,-.80,1.17,.29,.04,.56,.90,glass);
  driverGlass.name='Roll-down driver window';
  for(const x of [-.40,.40])box(root,x,1.01,-.22,.47,.55,.19,seat,-.15);
  box(root,-.39,1.028,.095,.36,.39,.25,coat);
  const head=new T.Group();head.position.set(-.39,1.328,.17);root.add(head);
  const face=new T.Mesh(new T.IcosahedronGeometry(.168,0),skin);face.scale.set(.89,1.11,.95);head.add(face);
  const cap=new T.Mesh(new T.IcosahedronGeometry(.175,0),hair);cap.position.y=.075;cap.scale.set(.92,.63,.91);head.add(cap);
  for(const x of [-.057,.057])box(head,x,.003,.135,.027,.022,.015,rubber);
  box(root,-.39,1.02,.62,.28,.055,.07,rubber);
  // Keep the body material batches small for the mobile renderer.
  const buckets=new Map();
  for(const part of [...root.children]){
    if(!part.isMesh||part===driverGlass)continue;
    part.updateMatrix();
    const bucket=buckets.get(part.material)||[];
    bucket.push(part.geometry.applyMatrix4(part.matrix));
    buckets.set(part.material,bucket);root.remove(part);
  }
  for(const [material,parts] of buckets){
    const merged=mergeGeometries(parts,false);
    if(merged){root.add(new T.Mesh(merged,material));for(const part of parts)part.dispose();}
    else for(const part of parts)root.add(new T.Mesh(part,material));
  }
  const colors=[0x547c7a,0x6b7696,0xa48245,0x74465a];
  return {root,driverGlass,update(parked,id,time,talking){
    paint.color.setHex(colors[Math.max(0,id-1)%colors.length]);
    driverGlass.position.y=1.17-.57*(parked?Math.min(1,time*3.1):0);
    driverGlass.visible=!parked||time<.34;
    head.rotation.y=parked?-.85+.1*Math.sin(time*2.1):0;
    head.rotation.z=talking?Math.sin(time*5)*.08:0;
  }};
}
