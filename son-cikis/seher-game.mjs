import {lines} from './seher-lines.mjs';
import {portal} from './seher-world.mjs';
import {createView,lengths} from './seher-view.mjs?v=party2';
const order='arrival hey who walk trail fairy fairy2 plot plan approach hide search gap gate aye run stop escape camp sit story story2 sleep wake march escort prison king away end'.split(' ');
const timed={arrival:2.6,sleep:2.39,prison:2.69,away:3.06};
const actor={fairy:1,fairy2:2,gate:3,aye:4,stop:3,wake:3,march:4,king:5};
const names=['Aras','Elif','Ladin','Yüzbaşı','Muhafız','Kral'];
const jobs={arrival:'Şafağın ötesi',trail:'Aras’ı takip et',approach:'Şatonun çitlerine ulaş',hide:'Muhafızlardan saklan',search:'Geçidi bul',gap:'Duvarı takip et',escape:'Ormana kaç',sit:'Kamp ateşi',sleep:'Gece çökerken',escort:'Muhafızların gözetiminde',prison:'Güneş Zindanı',away:'Kralın sırrı',end:'Bölüm sonu'};
const actions={hide:'Çite saklan',search:'Aralıktan geç',sit:'Ateşin başına otur',end:'Yola geri dön'};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const style=`
body.seher-active > :not(.game-render-surface):not(#seher-ui){display:none!important}
body.seher-active{cursor:auto!important;overflow:hidden}
#seher-ui{position:fixed;inset:0;z-index:2147483600;color:#fff6db;touch-action:none;user-select:none;font:16px/1.33 Georgia,serif;box-shadow:inset 0 0 10vmin #25052c48;--ink:linear-gradient(120deg,#211738f5,#3c244af5);--edge:1px solid #efc677;--pad:max(14px,env(safe-area-inset-left))}
#seher-ui [hidden],#seher-ui[hidden]{display:none!important}
#seher-ui button,#seher-ui .scroll{color:#fff5d7;font:inherit;background:var(--ink);border:var(--edge);border-radius:17px 5px;box-shadow:0 3px 18px #1f0b355c,inset 0 0 0 3px #3d2349,inset 0 0 0 4px #ffd27842;text-shadow:0 1px 4px #110326;box-sizing:border-box;letter-spacing:.01em}
#seher-ui button{cursor:pointer;min-height:44px;padding:10px 19px;touch-action:none}
#seher-ui button:hover{color:#ffe181;background:#48234d}
#seher-ui .back{position:absolute;right:max(14px,env(safe-area-inset-right));top:max(14px,env(safe-area-inset-top));font-size:15px}
#seher-ui .quest{position:absolute;top:max(14px,env(safe-area-inset-top));left:var(--pad);padding:11px 24px;max-width:calc(100% - 162px)}
#seher-ui small{display:block;font:bold 10px/1.55 system-ui;letter-spacing:.21em;color:#ffd17e;text-transform:uppercase}
#seher-ui .dist{margin-left:.55em;color:#ffdf94}
#seher-ui .caption{position:absolute;bottom:max(4.4%,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);width:max-content;max-width:min(88%,730px);padding:12px 28px 16px;text-align:center;font-size:clamp(15px,2vw,21px);line-height:1.37}
#seher-ui .caption b{display:block;color:#ffda88;margin-bottom:.25em;font:700 13px/1.3 system-ui;letter-spacing:.09em}
#seher-ui .action{position:absolute;bottom:max(6%,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);padding:14px 23px;color:#ffe69f;max-width:90%;white-space:nowrap}
#seher-ui .hint{position:absolute;left:50%;transform:translateX(-50%);bottom:max(4%,env(safe-area-inset-bottom));width:max-content;max-width:60%;padding:9px 19px;text-align:center;font:600 13px system-ui}
#seher-ui .stick{position:absolute;left:calc(var(--pad) + 12px);bottom:max(7%,env(safe-area-inset-bottom));width:clamp(84px,21vmin,128px);aspect-ratio:1;border-radius:50%;border:1px solid #ffdd8d;background:#1811296e;box-shadow:0 0 0 5px #2e173049}
#seher-ui .stick i{position:absolute;inset:29%;border-radius:50%;background:#fff2be;box-shadow:0 2px 15px #4d204f}
#seher-ui .fade{position:absolute;inset:0;pointer-events:none}
#seher-ui .companion{position:absolute;transform:translate(-50%,-100%);font:600 12px/1.2 system-ui;background:#221431da;color:#ffedbc;border:1px solid #ffe2a8a6;border-radius:14px;padding:4px 9px;max-width:26vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
#seher-ui .crew{display:block;color:#ffe2a5;font:600 11px/1.4 system-ui;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:min(44vw,310px)}
#seher-ui .close{position:absolute;inset:0;background:#1d092c70;display:grid;place-items:center;text-align:center}
#seher-ui .close div{padding:24px;max-width:80vw}
#seher-ui .close button{margin:8px}
@media(max-height:510px),(max-width:590px){
 #seher-ui .quest{font-size:14px;padding:8px 14px}#seher-ui .back{font-size:14px;padding:8px 13px}
 #seher-ui .caption{font-size:15px;padding:8px 15px;max-width:92%;bottom:max(9px,env(safe-area-inset-bottom))}
 #seher-ui .caption b{font-size:11px}#seher-ui .hint{font-size:12px;left:59%;max-width:55%}
 #seher-ui small{font-size:9px}
}`;
function interfaceRoot(){
  const el=document.createElement('div');el.id='seher-ui';el.hidden=true;el.lang='tr';
  el.innerHTML=`<style>${style}</style><div class="fade"></div>
    <div class="scroll quest"><small>✦ Seher Kıyısı</small><span class="task"></span><span class="dist"></span><span class="crew"></span></div>
    <button class="back">↶ &nbsp; Geri dön</button>
    <div class="scroll caption" aria-live="polite"><b></b><span></span></div>
    <div class="scroll hint"></div><div class="stick"><i></i></div><button class="action"></button>
    <div class="close" hidden><div class="scroll"><p>Herkes birlikte ana yola dönecek.</p><button>Vazgeç</button><button>Birlikte dön</button></div></div>`;
  document.body.appendChild(el);return el;
}
function sound(api){
  let buffer,pending,clip,layer,filter,amp,spoken,epoch;
  function preload(){
    const ctx=api.context();if(!ctx||buffer||pending)return;
    pending=fetch(new URL('./assets/station-scenery/seher.mp3',import.meta.url)).then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer();})
      .then(data=>ctx.decodeAudioData(data)).then(b=>{buffer=b;}).catch(()=>{}).finally(()=>{pending=null;});
  }
  function stop(){if(clip){clip.stop();clip.disconnect();clip=null;}spoken=null;}
  function hush(){stop();if(layer){layer.stop();layer.disconnect();filter.disconnect();amp.disconnect();layer=null;}}
  function tick(line,age,shore,camp){
    const ctx=api.context();
    if(!ctx||ctx.state!=='running'||document.hidden){hush();return;}
    if(!layer){
      layer=ctx.createBufferSource();amp=ctx.createGain();filter=ctx.createBiquadFilter();
      const b=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),a=b.getChannelData(0);
      for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1;
      layer.buffer=b;layer.loop=true;layer.connect(filter);filter.connect(amp);amp.gain.value=0;filter.type='lowpass';
      amp.connect(api.destination(ctx));layer.start();
    }
    filter.frequency.value=camp?1250:460;
    amp.gain.setTargetAtTime(shore?.093:camp?.027:.012,ctx.currentTime,.3);
    if(!api.voices()||!line||!buffer){stop();return;}
    if(spoken!==line&&age<line.duration-.045){
      stop();spoken=line;clip=ctx.createBufferSource();clip.buffer=buffer;
      epoch=ctx.currentTime-age;clip.connect(api.destination(ctx));clip.start(0,line.start+age,line.duration-age);
    }
  }
  return {tick,preload,hush,stop,elapsed:()=>spoken?clip.context.currentTime-epoch:0,get waiting(){return !!pending&&!buffer;}};
}
export function seherChapter(api){
  const gate=portal(api.scene),audio=sound(api),ui=interfaceRoot(),q=s=>ui.querySelector(s);
  const caption=q('.caption'),task=q('.task'),action=q('.action'),hint=q('.hint'),stick=q('.stick'),knob=q('i'),shade=q('.fade'),dialog=q('.close');
  let world,active=false,phase=0,age=0,step=0,last=0,t=0,party=1,side=0,lookX=0,lookY=0,joyX=0,joyY=0;
  let plural=false,moving=false,lookId=null,stickId=null,px=0,py=0,netAt=0,cooldown=0,auto=false;
  const held=new Set(),inputs=new Map(),pending=new Set();
  const badges=Array.from({length:3},()=>{
    const tag=document.createElement('span');tag.className='companion';tag.hidden=true;ui.appendChild(tag);return tag;
  });
  let journey='',roster=[],waitSince=0,retryAt=0,awaiting=false,painted=false,ackAt=0,serial=0;
  function adopt(members){
    roster=members;party=members.length;
    const other=members.filter(p=>p.id!==api.id()).map(p=>p.name);
    const crew=q('.crew');
    crew.hidden=!other.length;
    const label=other.length?'Birlikte  ·  '+other.join(', '):'';
    if(crew.textContent!==label)crew.textContent=label;
  }
  function packet(){
    return {type:'seher',op:'state',journey,phase,step,age,t,party,plural,moving,roster,waiting:pending.size>0};
  }
  function invite(now){
    for(const id of pending)api.sendEntry(id,packet());
    retryAt=now+650;
  }
  function reset(){held.clear();lookId=stickId=null;joyX=joyY=0;knob.style.transform='';auto=false;}
  function setPhase(i,elapsed=0,d=0){
    audio.stop();phase=i;age=elapsed;step=d;side=lookX=lookY=0;moving=false;netAt=0;
    reset();inputs.clear();
  }
  function enter(pl){
    if(active)return;
    world??=createView();audio.preload();active=true;plural=pl;party=pl?2:1;
    api.enter();document.body.classList.add('seher-active');gate.root.visible=false;
    caption.hidden=action.hidden=hint.hidden=stick.hidden=true;caption.querySelector('span').textContent='';
    ui.hidden=false;dialog.hidden=true;last=performance.now();t=0;setPhase(0);
    painted=false;ackAt=0;waitSince=last;
    for(const tag of badges)tag.hidden=true;
  }
  function exit(relock=true){
    if(!active)return;
    active=false;audio.hush();reset();inputs.clear();ui.hidden=true;
    document.body.classList.remove('seher-active');cooldown=performance.now()+3500;
    if(!api.guest())api.send({type:'seher',op:'leave',journey});
    pending.clear();awaiting=false;journey='';roster=[];
    api.exit(relock);
  }
  function goHome(){
    if(api.guest())api.send({type:'seher',journey,op:'home'});
    else exit();
    dialog.hidden=true;
  }
  function back(){if(party>1)dialog.hidden=!dialog.hidden;else goHome();}
  q('.back').onclick=back;
  q('.close button').onclick=()=>{dialog.hidden=true;};
  q('.close button:last-child').onclick=goHome;
  function interact(){
    const k=order[phase];
    if(!dialog.hidden)return;
    if(k==='end'){back();return;}
    if(lengths[k]){if(k!=='escort')auto=!auto;return;}
    if(!actions[k]||(k==='search'&&age<1.46))return;
    if(api.guest())api.send({type:'seher',journey,op:'use',phase});
    else setPhase(phase+1);
  }
  action.onclick=interact;
  function key(e){
    if(!active||e.metaKey||e.ctrlKey||e.altKey)return;
    const down=e.type==='keydown';
    if(e.code==='Tab'||(e.code==='Enter'&&e.target.tagName==='BUTTON'))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(!down){held.delete(e.code);return;}
    if(e.repeat)return;
    if(e.code==='Escape')back();
    else if(e.code==='KeyE'||e.code==='Space')interact();
    else held.add(e.code);
  }
  window.addEventListener('keydown',key,true);window.addEventListener('keyup',key,true);
  window.addEventListener('blur',reset);
  document.addEventListener('visibilitychange',()=>{if(active){reset();audio.hush();last=performance.now();}});
  function pad(e){
    const r=stick.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
    const s=Math.max(.34,Math.hypot(x,y));joyX=x/s;joyY=-y/s;knob.style.transform='translate('+joyX*76+'%,'+(-joyY*76)+'%)';
  }
  ui.onpointerdown=e=>{
    api.context()?.resume().catch(()=>{});
    if(!dialog.hidden||e.target.closest('button'))return;
    ui.setPointerCapture(e.pointerId);
    if(stick.contains(e.target)){stickId=e.pointerId;pad(e);}
    else{lookId=e.pointerId;px=e.clientX;py=e.clientY;}
  };
  ui.onpointermove=e=>{
    if(e.pointerId===stickId)pad(e);
    if(e.pointerId!==lookId)return;
    lookX=clamp(lookX+(e.clientX-px)*.005,-2.87,2.87);lookY=clamp(lookY-(e.clientY-py)*.005,-1.03,1.03);
    px=e.clientX;py=e.clientY;
  };
  ui.onpointerup=ui.onlostpointercapture=ui.onpointercancel=e=>{
    if(stickId===e.pointerId){stickId=null;joyX=joyY=0;knob.style.transform='';}
    if(lookId===e.pointerId)lookId=null;
  };
  function road(r,car,now){
    gate.root.visible=false;
    if(!r||!car.ready||!car.occupants()[0]||now<cooldown)return;
    const {x,z,speed,roll,recoveryBusy}=car.pose;
    const east=x>(r.east+r.west)/2,edge=east?r.east:r.west,d=(edge-x)*(east?1:-1);
    if(d>67||d< -9||Math.abs(z-r.z)>r.width+4||roll||recoveryBusy)return;
    audio.preload();gate.show(edge,r.y,r.z,now*.001,r.width);
    if(d<=2.2&&Math.abs(speed)>.075&&Math.abs(z-r.z)<=r.width*.59&&!api.guest()){
      // Snapshot actual seats before moving the car. All room members still
      // share the adventure, but only riders hold the start barrier.
      const members=api.members();
      journey=api.id()+'-'+(++serial);
      api.park(east);enter(members.length>1);adopt(members);
      for(const p of members)if(p.rider&&p.id!==api.id())pending.add(p.id);
      invite(now);
    }
  }
  function receive(m,id){
    if(api.guest()){
      if(m.op==='leave'){if(!m.journey||m.journey===journey)exit(false);return;}
      if(m.op!=='state'||!Number.isInteger(m.phase)||!order[m.phase]||![m.age,m.step,m.t,m.party].every(Number.isFinite))return;
      if(m.journey&&journey&&m.journey!==journey)return;
      if(!active){journey=m.journey||'';enter(m.plural===true);}
      if(Array.isArray(m.roster)&&m.roster.length<=8&&m.roster.every(p=>typeof p?.id==='string'&&typeof p.name==='string'))adopt(m.roster);
      awaiting=m.waiting===true&&m.phase===0;
      if(phase!==m.phase)setPhase(m.phase,m.age,m.step);
      if(Math.abs(age-m.age)>.45){audio.stop();age=m.age;}
      step=m.step;t=m.t;party=clamp(m.party,1,8);moving=!!m.moving;
    }else if(active&&id){
      if(m.journey&&m.journey!==journey)return;
      if(m.op==='ready'){
        if(m.journey===journey&&pending.delete(id))netAt=0;
        return;
      }
      if(m.op==='home'){exit(false);return;}
      if(m.phase!==phase)return;
      if(m.op==='move'&&Number.isFinite(m.forward))inputs.set(id,{v:clamp(m.forward,-1,1),at:performance.now()});
      if(m.op==='use'&&actions[order[phase]]&&order[phase]!=='end'&&(order[phase]!=='search'||age>=1.46))setPhase(phase+1);
    }
  }
  const set=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
  function tick(now){
    const dt=clamp((now-last)/1000,0,.25);last=now;
    if(document.hidden&&!api.guest()&&party===1)return;
    const k=order[phase],line=lines[plural&&(k==='hey'||k==='who')?k+'s':k],speaker=line?actor[k]??0:-1;
    const path=lengths[k],walk=path&&k!=='escort',touch=api.touch(),guest=api.guest();
    const key=(...codes)=>codes.some(c=>held.has(c))?1:0;
    const forward=clamp((auto?1:joyY)+key('KeyW','ArrowUp')-key('KeyS','ArrowDown'),-1,1);
    if(!guest){
      if(now>=netAt){
        const members=api.members();
        for(const id of pending)if(!members.some(p=>p.id===id))pending.delete(id);
        if(members.length!==party||members.some((p,i)=>p.id!==roster[i]?.id))adopt(members);
        if(pending.size&&now-waitSince>20000){
          exit(false);api.notice('Yolcu portala bağlanamadı. İkiniz de oyunu yenileyip tekrar deneyin.');return;
        }
        if(pending.size&&now>=retryAt)invite(now);
      }
      if(path){
        let v=walk?forward:1;
        for(const {v:n,at} of inputs.values())if(now-at<450&&Math.abs(n)>Math.abs(v)&&walk)v=n;
        const before=step;
        step=clamp(step+dt*v*(k==='escape'?5.8:k==='gap'?2.42:k==='escort'?3.32:3.72),0,path);
        moving=Math.abs(step-before)>.001;
      }
    }
    if(walk)side=clamp(side+dt*(joyX+key('KeyD','ArrowRight')-key('KeyA','ArrowLeft'))*2,-.79,.79);
    if(lookId===null){lookX*=Math.exp(-dt*3.85);lookY*=Math.exp(-dt*3.85);}
    if(now>=netAt){
      if(guest){if(walk)api.send({type:'seher',journey,op:'move',phase,forward});}
      else if(party>1)api.send(packet());
      netAt=now+95;
    }
    const waiting=guest?awaiting:pending.size>0;
    // A receipt alone is not enough. Acknowledge only after a rendered frame.
    if(guest&&waiting&&painted&&!document.hidden&&now>=ackAt&&(!audio.waiting||now-waitSince>4000)){
      api.send({type:'seher',op:'ready',journey});ackAt=now+440;
    }
    if(!waiting&&!(k==='arrival'&&age>2&&audio.waiting&&t<6))age+=dt;
    t+=dt;audio.tick(line,age,phase<=6,phase>=18&&phase<=23);
    if(line&&!guest)age=Math.max(age,audio.elapsed());
    const limit=line?line.duration+.28:timed[k];
    if(!guest&&((limit&&age>=limit)||(path&&step>=path))){setPhase(phase+1);return;}
    if(document.hidden||!api.ready())return;
    const index=age*25,i=Math.floor(index),m=line?.mouth||'';
    const mouth=((parseInt(m[i]||'0',16)*(1-index+i)+parseInt(m[i+1]||'0',16)*(index-i))/15);
    const view=world.frame({k,t,age,step,side,lookX,lookY,mouth,speaker,party,moving,dt,reduced:api.reduced()});
    shade.style.background=view.fx;shade.style.opacity=waiting?.34:view.fade;
    const companions=roster.filter(p=>p.id!==api.id());
    badges.forEach((tag,n)=>{
      const a=view.labels[n],who=companions[n];
      tag.hidden=!a||!who||waiting||view.fade>.55;
      if(!tag.hidden){
        set(tag,who.name);tag.style.left=a.x+'%';tag.style.top=a.y+'%';
      }
    });
    set(task,waiting?'Yolcular bekleniyor…':jobs[k]||(phase<4?'Işığın içinden':phase<9?'Peri köyü':phase<17?'Şatonun kapısı':phase<23?'Ormandaki sır':phase<26?'Şafak baskını':'Kralın huzurunda'));
    set(q('.dist'),path?'↑ '+Math.ceil(path-step)+' m':'');
    caption.hidden=!line;
    if(line){set(q('.caption b'),'✦  '+names[speaker]+'  ✦');set(q('.caption span'),line.text);}
    stick.hidden=!walk||!touch;hint.hidden=!walk||touch;
    if(walk)set(hint,auto?'E  ·  Dur':'W  ·  Yürü      /      E  ·  Otomatik takip      /      Sürükle  ·  Bak');
    action.hidden=(!actions[k]&&!(walk&&touch))||(k==='search'&&age<1.46);
    action.style.left=walk?'69%':'50%';
    set(action,walk?(auto?'Dur':'Takip et'):(touch?'':'E  ·  ')+(actions[k]||''));
    api.render(world.scene,world.camera);painted=true;
  }
  return {road,receive,tick,exit,get active(){return active;}};
}
