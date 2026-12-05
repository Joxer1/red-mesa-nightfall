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

export function makeBarcodeScanner(THREE) {
  const scanner=new THREE.Group();
  scanner.name='Handheld barcode scanner';
  const material=(color,roughness=0.78)=>new THREE.MeshStandardMaterial({color,roughness,flatShading:true});
  const shell=material(0x263139), bumper=material(0x13191d,.97), grip=material(0x39464d,.9);
  const trigger=material(0xef8a28), glass=material(0x461e26,.27);
  const scanSlit=new THREE.MeshStandardMaterial({color:0xf33941,emissive:0xa91b24,emissiveIntensity:.8});
  const status=new THREE.MeshBasicMaterial({color:0x66efb6});
  const block=(size,position,mat)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(...size),mat);mesh.position.set(...position);
    scanner.add(mesh);return mesh;
  };
  // Eight-sided tapered molded housing; its front flares around the optical window.
  const hood=new THREE.Mesh(new THREE.CylinderGeometry(.083,.065,.16,8),shell);
  hood.rotation.x=-Math.PI/2;hood.scale.z=.70;hood.position.set(0,.035,-.062);scanner.add(hood);
  const nose=new THREE.Mesh(new THREE.CylinderGeometry(.088,.083,.034,8),bumper);
  nose.rotation.x=-Math.PI/2;nose.scale.z=.71;nose.position.set(0,.035,-.149);scanner.add(nose);
  block([.128,.059,.012],[0,.034,-.167],glass);
  block([.107,.008,.003],[0,.036,-.174],scanSlit);
  const handle=new THREE.Mesh(new THREE.CylinderGeometry(.050,.039,.178,8),grip);
  handle.rotation.x=-.39;handle.scale.z=.89;handle.position.set(0,-.066,.043);scanner.add(handle);
  const base=block([.089,.028,.084],[0,-.145,.072],bumper);base.rotation.x=-.39;
  const switchMesh=block([.056,.030,.031],[0,-.018,-.022],trigger);switchMesh.rotation.x=-.39;
  for(let i=0;i<3;i++){
    const rib=block([.071,.007,.008],[0,-.056-i*.021,.002+i*.008],bumper);
    rib.rotation.x=-.39;
  }
  block([.022,.005,.009],[0,.091,-.075],status);
  return scanner;
}
