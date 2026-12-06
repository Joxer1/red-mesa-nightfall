import {productBarcodeBars} from './product-packaging.mjs?v=1';
// The physical POS lease and scanner share the same cashier. Remember the last
// owner separately so stepping out of the monitor to aim does not drop the tool.
export function checkoutScannerOwner(order, cashierLock) {
  return cashierLock || order?.cashierId || null;
}
export function mayUseCheckoutScanner({active, peerId, actorId, order, cashierLock}) {
  if(!active)return false;
  if(!peerId)return !actorId;
  return Boolean(actorId && actorId===checkoutScannerOwner(order,cashierLock));
}
export const SCANNER_MOUNT=Object.freeze([.004,.023,-.134]);
export const SCANNER_TRIGGER=Object.freeze([-.017,-.025,-.015]);
export const SCANNER_TRIGGER_TRAVEL=.005;
const unit=n=>Math.min(1,Math.max(0,n));
const ease=n=>{const t=unit(n);return t*t*(3-2*t);};
const point=(a,b)=>a.map((p,i)=>p+b[i]);
export function scannerTriggerContact(press=0){
  const contact=point(SCANNER_MOUNT,SCANNER_TRIGGER);
  contact[2]+=SCANNER_TRIGGER_TRAVEL*unit(press);
  return contact;
}
export function scannerFingerRings(index,press=0){
  // In hand space, the index pad is on the switch face; the other phalanges
  // wrap the same canted grip that the palm backs from the other side.
  if(index===0){
    const [x,y,z]=scannerTriggerContact(press);
    return [
      [-.046,.008,-.078,.016,.013,.94],[-.045,-.004,-.110,.016,.012,1],
      [-.038,-.016,-.146,.014,.011,1],[-.025,-.016,-.155,.0115,.009,.98],
      [x-.004,y,z-.008,.010,.008,.975],[x+.003,y,z-.002,.005,.005,.95]
    ];
  }
  const i=index-1;
  const y=[-.036,-.064,-.085][i],x=[-.022,.007,.036][i],z=[-.119,-.114,-.106][i];
  return [
    [x,0,[-.071,-.072,-.066][i],.016-i*.002,.013,.95],
    [x+.003,-.017,z-.016,.015-i*.002,.012,.98],
    [x+.007,y+.015,z-.015,.013-i*.0017,.010,1],
    [x+.008,y+.001,z-.003,.012-i*.0018,.009,.99],
    [x+.004,y-.012,z+.010,.009-i*.001,.007,.97],
    [x,y-.010,z+.018,.004,.005,.94],
  ];
}
export function sampleCheckoutScan(progress){
  if(!Number.isFinite(progress)||progress<0||progress>=1)return {press:0,reach:0};
  return {press:ease((progress-.08)/.24)*(1-ease((progress-.52)/.36)),
    reach:ease(progress/.28)*(1-ease((progress-.57)/.43))};
}
const money=n=>Number.isFinite(n)?Math.max(0,Math.round(n*100)/100):0;
export function barcodeDisplay(order){
  const items=Array.isArray(order?.scanItems)?order.scanItems:[];
  const recent=Number.isInteger(order?.scannerLastIndex)&&items[order.scannerLastIndex]?.scanned
    ?items[order.scannerLastIndex]:[...items].reverse().find(i=>i?.scanned);
  const item=recent??items.find(i=>!i?.scanned);
  const code=String(item?.barcode||'RM-0000').replace(/[^A-Z0-9-]/gi,'').slice(0,12).toUpperCase()||'RM-0000';
  const count=items.length?items.reduce((n,i)=>n+Number(i?.scanned===true),0):0;
  const label=String(item?.label??'').trim().slice(0,38);
  return {code,label,price:money(item?.price),total:money(order?.scannedTotal),count,items:items.length,last:Boolean(recent)};
}
function paintBarcode(data,readout){
  const {context:ctx,texture}=data;
  if(!ctx||!texture)return;
  const w=256,h=128,fmt=v=>v.toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2});
  ctx.fillStyle='#161d32';ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#2f2645';ctx.fillRect(0,0,w,24);
  ctx.fillStyle='#ffa4df';ctx.font='bold 16px sans-serif';ctx.fillText(readout.last?'OKUTULDU':'HAZIR',9,18);
  ctx.textAlign='right';ctx.fillText(readout.count+'/'+readout.items,247,18);ctx.textAlign='left';
  ctx.fillStyle='#fff5fc';ctx.font='bold 21px sans-serif';ctx.fillText(readout.label||'—',10,46,235);
  ctx.fillStyle='#f5d7ee';ctx.fillRect(10,57,123,31);
  ctx.fillStyle='#26172b';
  for(const bar of productBarcodeBars(readout.code))ctx.fillRect(14+bar.x*.72,61,bar.width*.72,bar.guard?24:20);
  ctx.fillStyle='#f1d8ed';ctx.font='bold 13px monospace';ctx.fillText(readout.code,11,106);
  ctx.fillStyle='#ffa4df';ctx.font='bold 12px sans-serif';ctx.fillText(fmt(readout.price)+' ₺',145,68,100);ctx.fillText('TOPLAM',145,89);
  ctx.fillStyle='#fff5fc';ctx.font='bold 19px sans-serif';ctx.fillText(fmt(readout.total)+' ₺',145,112,100);
  texture.needsUpdate=true;
}
export function makeBarcodeScanner(THREE) {
  const scanner=new THREE.Group();
  scanner.name='POS · ekranlı el barkod okuyucusu';
  const mat=(color,roughness=.78)=>new THREE.MeshStandardMaterial({color,roughness,flatShading:true});
  const shell=mat(0x333c4b,.64), bumper=mat(0x151821,.94),grip=mat(0x414352,.89);
  const accent=mat(0x914773,.58),glass=mat(0x301e36,.24);
  const pink=new THREE.MeshBasicMaterial({color:0xff54be,toneMapped:false});
  const block=(size,pos,m)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(...size),m);mesh.position.set(...pos);scanner.add(mesh);return mesh;
  };
  const hood=new THREE.Mesh(new THREE.CylinderGeometry(.065,.052,.130,8),shell);
  hood.rotation.x=-Math.PI/2;hood.scale.z=.64;hood.position.set(0,.033,-.055);scanner.add(hood);
  const nose=new THREE.Mesh(new THREE.CylinderGeometry(.065,.065,.023,8),bumper);
  nose.rotation.x=-Math.PI/2;nose.scale.z=.64;nose.position.set(0,.033,-.124);scanner.add(nose);
  block([.103,.047,.009],[0,.033,-.138],glass);
  const slit=block([.090,.004,.002],[0,.030,-.1435],pink);
  const handle=new THREE.Mesh(new THREE.CylinderGeometry(.034,.028,.120,8),grip);
  handle.rotation.x=-.30;handle.scale.z=.95;handle.position.set(0,-.056,.032);scanner.add(handle);
  const base=block([.065,.016,.054],[0,-.116,.053],bumper);base.rotation.x=-.30;
  for(let i=0;i<3;i++)block([.048,.0038,.005],[0,-.045-i*.015,.002+i*.004],bumper).rotation.x=-.30;
  const trigger=block([.030,.017,.014],[SCANNER_TRIGGER[0]+.003,SCANNER_TRIGGER[1],SCANNER_TRIGGER[2]+.006],accent);
  trigger.rotation.x=-.23;
  const pane=new THREE.Group();pane.name='LCD • barkod ve tutar';pane.position.set(0,.077,-.041);
  pane.rotation.x=-1.02;scanner.add(pane);
  const rim=new THREE.Mesh(new THREE.BoxGeometry(.102,.054,.009),bumper);pane.add(rim);
  const canvas=globalThis.document?.createElement?.('canvas');
  if(canvas){canvas.width=256;canvas.height=128;}
  const context=canvas?.getContext('2d'),texture=context?new THREE.CanvasTexture(canvas):null;
  if(texture){texture.colorSpace=THREE.SRGBColorSpace;texture.minFilter=THREE.LinearFilter;texture.generateMipmaps=false;}
  const lcd=new THREE.Mesh(new THREE.PlaneGeometry(.091,.045),new THREE.MeshBasicMaterial({color:0xffffff,map:texture,toneMapped:false}));
  lcd.position.z=.0048;pane.add(lcd);
  const fanGeometry=new THREE.BufferGeometry();
  fanGeometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,-.17,0,-1,.17,0,-1],3));
  const fan=new THREE.Mesh(fanGeometry,new THREE.MeshBasicMaterial({
    color:0xff43aa,transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,opacity:.2,toneMapped:false
  }));
  fan.name='Pink scanner fan';fan.position.set(0,.030,-.144);fan.rotation.x=-.040;scanner.add(fan);
  fan.frustumCulled=false;
  const tip=block([.34,.003,.004],[0,.030,-.9],new THREE.MeshBasicMaterial({
    color:0xff78bf,transparent:true,depthWrite:false,opacity:.88,toneMapped:false
  }));
  tip.visible=false;
  const data={fan,slit,tip,trigger,triggerZ:trigger.position.z,texture,context,signature:''};
  scanner.userData.scanner=data;
  updateBarcodeScanner(scanner,null);
  return scanner;
}
export function updateBarcodeScanner(scanner,order,{press=0,distance=.56,paintSpot=false}={}){
  const data=scanner?.userData.scanner;
  if(!data)return;
  const count=order?.scanned,total=order?.scannedTotal,index=order?.scannerLastIndex,items=order?.scanItems?.length,first=order?.scanItems?.[0]?.barcode;
  if(data.lastOrder!==order||data.lastCount!==count||data.lastTotal!==total||data.lastIndex!==index||data.lastItems!==items||data.lastFirst!==first){
    Object.assign(data,{lastOrder:order,lastCount:count,lastTotal:total,lastIndex:index,lastItems:items,lastFirst:first});
    const readout=barcodeDisplay(order),signature=[readout.code,readout.label,readout.price,readout.total,readout.count,readout.items,readout.last].join('|');
    if(signature!==data.signature){data.signature=signature;data.readout=readout;paintBarcode(data,readout);}
  }
  const power=unit(press),length=Math.min(3.4,Math.max(.20,distance));
  data.trigger.position.z=data.triggerZ+power*SCANNER_TRIGGER_TRAVEL;
  data.fan.material.opacity=.16+.47*power;
  data.fan.scale.set(1+.62*power,1,length);
  data.tip.visible=Boolean(paintSpot&&power>.18);
  data.tip.position.set(0,.030-.040*length,-.144-length);
  data.tip.scale.x=1+.62*power;
}
export function disposeBarcodeRig(rig){
  if(!rig)return;
  const scanner=rig.userData.barcodeScanner??rig;
  scanner.userData.scanner?.texture?.dispose();
  const g=new Set(),m=new Set();
  rig.traverse(child=>{
    if(child.geometry)g.add(child.geometry);
    if(child.isSkinnedMesh)child.skeleton?.dispose();
    if(child.material)for(const item of (Array.isArray(child.material)?child.material:[child.material]))m.add(item);
  });
  for(const geo of g)if(!geo.userData.wradSharedGeometry)geo.dispose();
  for(const mat of m)if(mat!==rig.userData.scannerBorrowedMaterial&&!mat.userData.wradSharedMaterial)mat.dispose();
  const native=rig.userData.scannerNativeHand;
  if(native)native.visible=rig.userData.scannerNativeHandVisible;
  rig.removeFromParent();
}
