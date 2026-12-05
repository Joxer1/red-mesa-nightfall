// Vehicles face local +Z in the station kit. Paths and bay markings use its layout coordinates.
import * as THREE from 'three';

const point = (x, z) => new THREE.Vector3(x, 0, z);
const route = (...points) => new THREE.CatmullRomCurve3(points);
const pricePerLitre = 6;
const introDuration = 16;
const stations = [
  ['88.2 FM · Mesa Gece', '“Son şarkımız gece vardiyasına gidenlere. Red Mesa sapağı hemen sağınızda.”'],
  ['103.7 FM · Yol bülteni', '“Eski köprü iki yıldır kapalı. Köprü yönünden gelen trafik ihbarlarını merkeze bildirin.”'],
  ['91.4 FM · İstasyon telsizi', '“Anahtar sende kalsın. Pompaya biri yanaşırsa önce kaç litre istediğini sor.”']
];

function positionOnRoute(car, path, progress) {
  const t = THREE.MathUtils.clamp(progress, 0, 1);
  path.getPointAt(t, car.position);
  const direction = path.getTangentAt(t);
  car.rotation.y = Math.atan2(direction.x, direction.z);
}

function sedan(model, color) {
  if (model) return model.scene.clone(true);
  const car = new THREE.Group();
  const box = (x, y, z, w, h, d, tint) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:tint}));
    mesh.position.set(x,y,z);
    car.add(mesh);
  };
  box(0,.63,0,1.85,.65,4.4,color);
  box(0,1.12,-.1,1.55,.52,2.05,0x34464a);
  for (const x of [-.91,.91]) for (const z of [-1.35,1.35]) box(x,.34,z,.22,.61,.69,0x17191a);
  for (const x of [-.64,.64]) box(x,.72,2.21,.34,.17,.04,0xffe3ae);
  return car;
}

function radio() {
  let context, bus;
  return {
    start() {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      try {
        context = new AudioContext();
        bus = context.createGain();
        bus.gain.value = .07;
        bus.connect(context.destination);
        context.resume().catch(()=>{});
      } catch { context = null; }
    },
    note(channel, beat) {
      if (context?.state !== 'running') return;
      const notes = [[196,247,294,247,220,262,330,262],[440,330,0,0],[247,0,247,330,0,0]];
      const hz = notes[channel][beat % notes[channel].length];
      if (!hz) return;
      const t = context.currentTime, osc = context.createOscillator(), gain = context.createGain();
      osc.type = channel === 0 ? 'triangle' : 'sine';
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(.001,t);
      gain.gain.exponentialRampToValueAtTime(.65,t+.015);
      gain.gain.exponentialRampToValueAtTime(.001,t+.25);
      osc.connect(gain); gain.connect(bus);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      osc.start(t); osc.stop(t+.27);
    },
    stop() { if (context) context.close().catch(()=>{}); context = null; }
  };
}

export function createForecourt({layout, models, root, collisionBoxes, credit, notice, onPark}) {
  const items = new Map(layout.items.map(item => [item.id,item]));
  const at = id => new THREE.Vector3().fromArray(items.get(id).position);
  const bay = at('bay-patio-0'), adjacent = at('bay-patio-1');
  const spacing = adjacent.x - bay.x;
  const paint = new THREE.MeshBasicMaterial({color:0xe6d7a5});
  const stripe = new THREE.BoxGeometry(.12,.018,5.5);
  for (let i=0; i<3; i++) {
    const line = new THREE.Mesh(stripe,paint);
    line.position.set(bay.x + spacing*(i-.5),.025,bay.z);
    root.add(line);
  }

  const roadZ = at('road-sedan').z;
  const entryX = at('kerb-4').x;
  const exitX = at('kerb-1').x;
  const startX = at('road-6').x;
  const drive = route(point(startX,roadZ),point(entryX+6,roadZ),point(entryX,roadZ-2),
    point(entryX-1,9),point(bay.x,1),point(bay.x,bay.z));
  const pump = at('pump-b1');
  const dock = point(pump.x,pump.z+2.65);
  const inbound = route(point(startX,roadZ),point(entryX+6,roadZ),point(entryX,roadZ-2),
    point(entryX-3,dock.z+1),point(1,dock.z),dock);
  const outbound = route(dock,point(exitX+5,dock.z),point(exitX,dock.z+2),
    point(exitX,roadZ-3),point(exitX-4,roadZ),point(at('road-0').x-2,roadZ));

  const owner = sedan(models.get('passenger-car'),0x814334);
  const visitor = sedan(models.get('passenger-car'),0x445847);
  root.add(owner,visitor);
  positionOnRoute(owner,drive,1);
  visitor.visible = false;
  const ownerBlock = {x:bay.x,z:bay.z,halfX:.96,halfZ:2.35};
  const visitorBlock = {x:dock.x,z:dock.z,halfX:2.35,halfZ:.96};
  collisionBoxes.push(ownerBlock);
  const servicePoint = point(dock.x+1.25,dock.z-1.0);
  const hosePath = route(new THREE.Vector3(pump.x+.25,1.3,pump.z+.35),
    new THREE.Vector3(pump.x+.48,.25,pump.z+1.15),
    new THREE.Vector3(servicePoint.x,.88,servicePoint.z));
  const hose = new THREE.Mesh(new THREE.TubeGeometry(hosePath,12,.048,6,false),
    new THREE.MeshStandardMaterial({color:0x242226,roughness:.95}));
  root.add(hose);
  hose.visible = false;

  const shot = new THREE.PerspectiveCamera(57,1,.1,220);
  const eye = new THREE.Vector3(), aim = new THREE.Vector3();
  const audio = radio();
  const caption = document.getElementById('drive-caption'), dial = document.getElementById('drive-dial');
  let intro = 'new', elapsed = 0, channel = 0, beat = -1, cue = 0;
  const tune = n => {
    channel = n; dial.textContent = stations[n][0]; caption.textContent = stations[n][1];
    audio.note(n,0);
  };
  function finish() {
    if (intro !== 'driving') return;
    intro = 'parked'; audio.stop();
    positionOnRoute(owner,drive,1);
    collisionBoxes.push(ownerBlock);
    document.body.classList.remove('driving');
    onPark(point(bay.x-1.72,bay.z+.35));
  }
  function updateDrive(dt,aspect) {
    elapsed += dt;
    const t = Math.min(elapsed/introDuration,1);
    const travel = 1-(1-t)**1.35;
    positionOnRoute(owner,drive,travel);
    eye.set(-1.5,2.55,-5.1).applyQuaternion(owner.quaternion).add(owner.position);
    aim.set(0,1,3.5).applyQuaternion(owner.quaternion).add(owner.position);
    shot.position.copy(eye); shot.lookAt(aim);
    if (shot.aspect !== aspect) { shot.aspect=aspect; shot.updateProjectionMatrix(); }
    const nextCue = elapsed>=10.5 ? 2 : elapsed>=4.7 ? 1 : 0;
    if (nextCue !== cue) { cue=nextCue; tune(cue); }
    const nextBeat = Math.floor(elapsed/.45);
    if (nextBeat !== beat) { beat=nextBeat; audio.note(channel,beat); }
    if (t===1) finish();
  }

  const sale = {phase:'idle',id:0,time:0,litres:0,request:0};
  const docked = () => sale.phase==='waiting' || sale.phase==='filling';
  function renderSale() {
    visitor.visible = sale.phase!=='idle';
    hose.visible = sale.phase==='filling';
    const idx = collisionBoxes.indexOf(visitorBlock);
    if (docked() && idx<0) collisionBoxes.push(visitorBlock);
    if (!docked() && idx>=0) collisionBoxes.splice(idx,1);
    if (!visitor.visible) return;
    if (sale.phase==='leaving') positionOnRoute(visitor,outbound,sale.time/7);
    else positionOnRoute(visitor,inbound,sale.phase==='arriving' ? sale.time/8 : 1);
  }
  function tick(dt) {
    sale.time += dt;
    switch (sale.phase) {
      case 'idle':
        if (sale.time >= (sale.id ? 11 : 2)) {
          sale.id++; sale.phase='arriving'; sale.litres=0; sale.time=0;
          sale.request = 8+Math.floor(Math.random()*9);
        }
        break;
      case 'arriving':
        if (sale.time>=8) {
          sale.phase='waiting'; sale.time=0;
          notice(sale.id===1 ? 'Sürücü: “Köprüden geldim. Radyoda ne diyorlar?”' : 'Bir araç yakıt için pompaya yanaştı.');
        }
        break;
      case 'filling': {
        const next = Math.min(sale.request,Math.floor(sale.time*2));
        const delivered = next-sale.litres;
        if (delivered>0) {
          sale.litres=next;
          const complete=next===sale.request;
          credit(delivered*pricePerLitre,complete);
          if (complete) {
            notice('Yakıt fişi · '+next+' L · ₺'+(next*pricePerLitre)+' kasaya girdi.');
            sale.phase='leaving'; sale.time=0;
          }
        }
        break;
      }
      case 'leaving':
        if (sale.time>=7) { sale.phase='idle'; sale.time=0; }
        break;
    }
    renderSale();
  }
  function near(position) {
    return position && Math.hypot(position.x-servicePoint.x,position.z-servicePoint.z)<3;
  }
  return {
    get driving() { return intro==='driving'; },
    get camera() { return shot; },
    begin() {
      if (intro!=='new') return;
      intro='driving';
      collisionBoxes.splice(collisionBoxes.indexOf(ownerBlock),1);
      document.body.classList.add('driving'); audio.start(); tune(0); updateDrive(0,innerWidth/innerHeight);
    },
    tune:()=>tune((channel+1)%stations.length), finish, updateDrive, tick,
    get saleId() { return sale.id; },
    get waiting() { return sale.phase==='waiting'; },
    get status() {
      if (sale.phase==='waiting') return 'Ön pompa · '+sale.request+' L bekleniyor';
      if (sale.phase==='filling') return 'Dolum · '+sale.litres+' / '+sale.request+' L';
      return '';
    },
    prompt(position) {
      if (!near(position) || !docked()) return '';
      return sale.phase==='waiting' ? 'Yakıt doldur · '+sale.request+' L · ₺'+pricePerLitre+'/L' :
        'Dolum · '+sale.litres+' / '+sale.request+' L · ₺'+sale.litres*pricePerLitre;
    },
    startFuel(id,position) {
      if (id!==sale.id || sale.phase!=='waiting' || !near(position)) return;
      sale.phase='filling'; sale.time=0; renderSale();
    },
    snapshot:()=>({...sale}),
    sync(snapshot) { if (snapshot) { Object.assign(sale,snapshot); renderSale(); } }
  };
}
