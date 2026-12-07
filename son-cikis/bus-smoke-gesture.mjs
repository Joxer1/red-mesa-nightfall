// Hand-local pinch and prop marks. The cigarette crosses the gap between
// the index and middle finger pads instead of pointing down the forearm.
export const BUS_CIGARETTE=Object.freeze({radius:.0048,filter:.018,tip:.057,scale:.64,
  pinch:Object.freeze([-.0285,-.0075,-.138])});
const clamp=t=>Math.max(0,Math.min(1,t));
const s=t=>{t=clamp(t);return t*t*(3-2*t);};
export function busSmokeBeat(age){
  const equip=s((age-.65)/.32),start=.84,end=2.12;
  const first=age<end+.22?s((age-start)/.37)*(1-s((age-1.71)/.41)):0;
  const lighter=s((age-.93)/.24)*(1-s((age-1.48)/.36));
  const ignition=s((age-1.19)/.11)*(1-s((age-1.41)/.13));
  const period=5.10,t=age<3.18?-1:(age-3.18)%period;
  const later=s(t/.40)*(1-s((t-1.17)/.58));
  return {equip,puff:Math.max(first,later),light:lighter,ignition,
    wisp:s((age-1.27)/.23)*(.22+Math.max(first,later)*.71),age};
}
export function busSmokeFingerRings(i,source=-1){
  const rings=[
    [[.045,.005,-.061,.017,.012,.95],[.047,.002,-.096,.0157,.0115,.98],
     [.047,-.002,-.125,.014,.0105,1],[.047,-.011,-.143,.0132,.0096,.97],
     [.046,-.021,-.155,.0095,.0078,.95],[.045,-.027,-.161,.0038,.0041,.94]],
    [[.013,.005,-.068,.017,.012,.95],[.010,.000,-.100,.0154,.0113,.98],
     [.010,-.005,-.125,.014,.0106,1],[.010,-.012,-.145,.0132,.0095,.97],
     [.012,-.024,-.158,.0095,.0078,.95],[.014,-.031,-.167,.0038,.0041,.94]],
    [[-.019,0,-.065,.016,.0115,.95],[-.020,-.009,-.101,.016,.011,.98],
     [-.021,-.032,-.123,.014,.010,1],[-.021,-.057,-.116,.0115,.009,.97],
     [-.020,-.063,-.098,.008,.007,.95],[-.020,-.061,-.091,.0035,.0039,.94]],
    [[-.048,0,-.055,.014,.0105,.95],[-.053,-.008,-.085,.014,.010,.98],
     [-.052,-.024,-.104,.012,.009,1],[-.050,-.048,-.101,.010,.008,.97],
     [-.043,-.054,-.084,.008,.006,.95],[-.041,-.051,-.078,.0034,.0037,.94]],
  ][i];
  return rings.map(([x,...rest])=>[source*x,...rest]);
}
function basis(T,digitAxis,propAxis){
  const z=digitAxis.clone().negate().normalize();
  const y=propAxis.clone().addScaledVector(z,-propAxis.dot(z)).normalize();
  const x=new T.Vector3().crossVectors(y,z).normalize();
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
}
export function busSmokeHandTarget(T,shoulder,head,headRotation,bodyYaw,beat,handScale=1,mouthInHead){
  const bodyForward=new T.Vector3(Math.sin(bodyYaw),0,Math.cos(bodyYaw));
  const bodyRight=new T.Vector3(-Math.cos(bodyYaw),0,Math.sin(bodyYaw));
  const forward=new T.Vector3(0,0,1).applyQuaternion(headRotation);
  const right=new T.Vector3(-1,0,0).applyQuaternion(headRotation);
  const up=new T.Vector3(0,1,0).applyQuaternion(headRotation);
  const mouth=head.clone().add((mouthInHead??new T.Vector3(-.022,.071,.151)).clone().applyQuaternion(headRotation));
  const wristLow=shoulder.clone().addScaledVector(bodyRight,.091).addScaledVector(bodyForward,.103);
  wristLow.y-=.356;
  const low=basis(T,new T.Vector3(0,-.72,0).addScaledVector(bodyForward,.56).addScaledVector(bodyRight,.12),
    bodyForward.clone().addScaledVector(bodyRight,.31).add(new T.Vector3(0,.30,0)));
  // Back of hand approximately out from the face. The finger axes lie
  // across and slightly down; +Y, the cigarette's local axis, points out.
  const raised=basis(T,right.clone().multiplyScalar(-.78).addScaledVector(up,.36),
    forward.clone().addScaledVector(right,.19).addScaledVector(up,.135));
  const orientation=low.slerp(raised,beat.puff);
  const axis=new T.Vector3(0,1,0).applyQuaternion(orientation);
  const spaceScale=handScale*BUS_CIGARETTE.scale;
  const pinchOffset=new T.Vector3(...BUS_CIGARETTE.pinch).multiplyScalar(spaceScale).applyQuaternion(orientation);
  const wristHigh=mouth.clone().addScaledVector(axis,BUS_CIGARETTE.filter*handScale).sub(pinchOffset);
  const wrist=wristLow.lerp(wristHigh,beat.puff);
  return {mouth,wrist,orientation,axis};
}
