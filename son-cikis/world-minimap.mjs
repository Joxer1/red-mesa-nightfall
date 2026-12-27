import {paintWorldMapTerrain,paintWorldMapVegetation} from './world-map-terrain.mjs?v=1';
import {planWorldMapRoute,worldMapRouteProgress,worldMapDirections,worldMapDistanceText} from './world-map-routing.mjs?v=1';
import {createWorldMapVoice} from './world-map-voice.mjs?v=masteraudio1';
const css=new URL('./assets/station-scenery/world-minimap.css?v=terrain-nav1',import.meta.url);
const clips=Object.fromEntries(['start','forward','left','right','left-ahead','right-ahead','u-turn','off-route','arrive']
  .map(cue=>[cue,'./assets/station-scenery/map-navigation/'+cue+'.mp3']));
const finite=point=>Number.isFinite(point?.x)&&Number.isFinite(point?.z);
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const KEY='son-cikis-world-map-v2';
const TURN=.23, TILT=.62, COS=Math.cos(TURN), SIN=Math.sin(TURN), LIFT=.68;
const plane=(x,z)=>[COS*x-SIN*z,(SIN*x+COS*z)*TILT];
export function mapFrame(bounds,w,h){
  const pad=Math.min(18,w*.12,h*.12);
  const cx=(bounds.minX+bounds.maxX)/2,cz=(bounds.minZ+bounds.maxZ)/2;
  const corners=[plane(bounds.minX-cx,bounds.minZ-cz),plane(bounds.maxX-cx,bounds.minZ-cz),
    plane(bounds.maxX-cx,bounds.maxZ-cz),plane(bounds.minX-cx,bounds.maxZ-cz)];
  const extent=axis=>Math.max(1,2*Math.max(...corners.map(v=>Math.abs(v[axis]))));
  const scale=Math.min((w-2*pad)/extent(0),(h-2*pad)/extent(1));
  return {
    point:({x,z},height=0)=>{
      const [u,v]=plane(x-cx,z-cz);
      return {x:u*scale+w/2,y:(v-height*LIFT)*scale+h/2};
    },
    world:(x,y)=>{
      const a=(x-w/2)/scale,b=(y-h/2)/scale/TILT;
      return {x:clamp(a*COS+b*SIN+cx,bounds.minX,bounds.maxX),z:clamp(-a*SIN+b*COS+cz,bounds.minZ,bounds.maxZ)};
    },
    scale,
  };
}
export function mapIconHeading(yaw){
  const [x,y]=plane(-Math.sin(yaw),-Math.cos(yaw));
  return Math.atan2(x,-y);
}
const themes={
  station:['#f1d29b','#c69562','#a16e51'],canopy:['#aecfbd','#769b88','#527968'],depot:['#bdba9b','#878b70','#666e5b'],
  home:['#efd5a6','#b5a17b','#88735f'],dealer:['#f1cd77','#b18853','#8c6844'],
  mechanic:['#c6cab1','#909a7c','#72806b'],default:['#e2c69b','#ae956e','#846b54'],
};
const fallbackShapes={
  fuel:{width:17,depth:12,height:4,tone:'station'},home:{width:9,depth:8,height:4,tone:'home'},
  dealer:{width:17,depth:12,height:5,tone:'dealer'},dealership:{width:17,depth:12,height:5,tone:'dealer'},
  mechanic:{width:16,depth:10,height:5,tone:'mechanic'},
};
export function mapBuildingCorners(p){
  const yaw=Number.isFinite(p.yaw)?p.yaw:0,c=Math.cos(yaw),s=Math.sin(yaw),w=p.width/2,d=p.depth/2;
  return [[-w,-d],[w,-d],[w,d],[-w,d]].map(([x,z])=>({x:p.x+x*c+z*s,z:p.z-x*s+z*c}));
}
export const waypointReached=(p,w,r=8)=>finite(p)&&finite(w)&&Math.hypot(p.x-w.x,p.z-w.z)<=r;
export function createWorldMinimap({sample,canOpen=()=>true,onOpen,onClose,settingsMount}={}){
  let prefs={visible:true,size:'normal',voice:true},open=false,fromMenu=false,compact=false,waypoint=null,nextDraw=0,data,map,returnFocus;
  let navigation=null,routeSerial=0,hint='',arrivalUntil=0,viewZoom=1,viewCenter=null,skipClickUntil=0;
  try{
    const saved=JSON.parse(localStorage.getItem(KEY));
    if(saved){prefs.visible=saved.visible===true;prefs.size=['small','wide'].includes(saved.size)?saved.size:'normal';prefs.voice=saved.voice!==false;}
  }catch{}
  const store=()=>{try{localStorage.setItem(KEY,JSON.stringify(prefs));}catch{}};
  const el=(tag,cls='',str='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=str;return n;};
  const button=(str,cls='')=>{const n=el('button',cls,str);n.type='button';return n;};
  const link=el('link');link.rel='stylesheet';link.href=css;document.head.append(link);
  const root=el('aside','world-map');root.hidden=true;
  const toggle=button('Harita','world-map-toggle');toggle.title='Tam ekran harita (M)';toggle.setAttribute('aria-expanded','false');
  const minimize=button('−','world-map-minimize');minimize.setAttribute('aria-label','Mini haritayı küçült');
  const mini=el('canvas','world-map-mini'),distance=el('span','world-map-distance');mini.setAttribute('aria-hidden','true');
  const panel=el('section','world-map-panel');panel.hidden=true;
  panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Dünya haritası');
  const head=el('header');head.append(el('strong','','Dünya haritası'));
  const controls=el('div','world-map-view-tools'),zoomOut=button('−'),zoomIn=button('+'),close=button('Kapat');
  zoomOut.setAttribute('aria-label','Haritayı uzaklaştır');zoomIn.setAttribute('aria-label','Haritayı yakınlaştır');
  controls.append(zoomOut,zoomIn,close);head.append(controls);
  const big=el('canvas','world-map-big');big.setAttribute('aria-label','Haritaya dokunup hedef seç, yakınlaştırmak için iki parmak kullan');
  const mapPointers=new Map(),paintStates=new WeakMap();
  const legends=el('div','world-map-legends');
  const status=el('span','world-map-status');status.setAttribute('aria-live','polite');
  const clear=button('Hedefi kaldır');clear.hidden=true;
  const collapseInPanel=button('Mini haritayı küçült');
  const voiceButton=button('Sesi kapat');
  const footerTools=el('div','world-map-footer-tools');footerTools.append(voiceButton,collapseInPanel,clear);
  const navHint=el('div','world-map-nav-hint');navHint.hidden=true;
  const foot=el('footer');foot.append(status,footerTools);
  panel.append(head,big,legends,foot);root.append(toggle,minimize,mini,distance,navHint,panel);document.body.append(root);
  for(const name of ['pointerdown','pointerup','contextmenu','wheel']){
    root.addEventListener(name,e=>{if(name==='contextmenu')e.preventDefault();e.stopPropagation();});
  }
  const setting=el('div','world-map-settings'),show=el('input'),size=el('select'),voiceCheck=el('input');
  voiceCheck.type='checkbox';voiceCheck.checked=prefs.voice;
  const voice=createWorldMapVoice({clips});
  function syncVoice(){
    voice.setEnabled(prefs.voice);voiceCheck.checked=prefs.voice;
    voiceButton.textContent=prefs.voice?'Sesi kapat':'Sesi aç';voiceButton.setAttribute('aria-pressed',String(prefs.voice));
  }
  function setVoice(enabled){
    prefs.voice=enabled;syncVoice();store();
    if(enabled&&navigation){
      navigation.lastCue=null;
      say('start','Rota hazır.','start','sound-on');
    }
  }
  voiceCheck.onchange=()=>setVoice(voiceCheck.checked);voiceButton.onclick=()=>setVoice(!prefs.voice);
  syncVoice();
  show.type='checkbox';show.checked=prefs.visible;
  for(const [value,label] of [['small','Küçük'],['normal','Normal'],['wide','Büyük']]){const opt=el('option','',label);opt.value=value;size.append(opt);}
  size.value=prefs.size;
  const showLabel=el('label');showLabel.append(show,' Mini haritayı göster');const sizeLabel=el('label');sizeLabel.append('Harita boyutu ',size);
  setting.append(showLabel,sizeLabel,el('label'));setting.lastChild.append(voiceCheck,' Sesli yol tarifi');settingsMount?.append(setting);
  function pref(){
    root.dataset.size=prefs.size;mini.hidden=!prefs.visible||compact;root.dataset.miniVisible=String(!mini.hidden);minimize.hidden=!prefs.visible;
    minimize.textContent=compact?'+':'−';const caption=compact?'Mini haritayı geri aç':'Mini haritayı küçült';
    minimize.setAttribute('aria-label',caption);collapseInPanel.textContent=caption;collapseInPanel.hidden=!prefs.visible;
    nextDraw=0;
  }
  minimize.onclick=collapseInPanel.onclick=()=>{compact=!compact;pref();};
  show.onchange=()=>{prefs.visible=show.checked;store();pref();};
  size.onchange=()=>{prefs.size=size.value;store();pref();};
  pref();
  status.textContent='Haritadan bir hedef seç.';
  function say(cue,text,priority='normal',key=cue){
    if(prefs.voice)voice.notify(routeSerial+':'+key,text,{cue,priority});
  }
  function resetNavigation(snap,recalculate=false,now=performance.now()){
    const route=planWorldMapRoute(snap,waypoint,snap.road,{mode:snap.mode,originAccess:snap.originAccess});
    navigation=route?{route,tracker:{progress:0,remaining:route.total,offset:0,index:0},offSince:0,rebuiltAt:now,lastCue:null}:null;
    ++routeSerial;
    if(recalculate)voice.stop();
  }
  function pin(p,label='Hedef',arrived=false){
    voice.stop();waypoint=finite(p)?{...p,label}:null;
    hint='';navigation=null;arrivalUntil=arrived?performance.now()+3900:0;
    clear.hidden=!waypoint;status.textContent=arrived?'Hedefine vardın.':waypoint?'Hedef: '+waypoint.label:'Haritadan bir hedef seç.';nextDraw=0;
    if(waypoint){
      const snap=sample?.()||data;
      if(finite(snap)){resetNavigation(snap);say('start','Rota hazır.','start');}
    }else if(arrived){++routeSerial;say('arrive','Hedefine vardın.','arrival');}
  }
  function updateLegends(){
    const locations=(data?.landmarks||[]).filter(finite);
    const stamp=locations.map(p=>p.id+':'+p.x+':'+p.z).join('|');
    if(legends.dataset.stamp===stamp)return;
    legends.dataset.stamp=stamp;legends.replaceChildren(...locations.map(p=>{
      const n=button(p.label);n.onclick=()=>pin(p,p.label);return n;
    }));
  }
  function setOpen(value,focusGame=false,menu=false){
    if(value===open||(value&&!menu&&!canOpen()))return;
    const wasFromMenu=fromMenu;
    open=value;fromMenu=value&&menu;
    panel.hidden=!open;root.dataset.open=String(open);toggle.setAttribute('aria-expanded',String(open));nextDraw=0;
    if(open){
      root.hidden=false;returnFocus=document.activeElement;
      if(!fromMenu)onOpen?.();
      updateLegends();close.focus({preventScroll:true});
    }else{
      if(returnFocus instanceof HTMLElement&&returnFocus.isConnected){
        returnFocus.focus({preventScroll:true});
      }
      if(!wasFromMenu)onClose?.(focusGame);
    }
  }
  const flip=()=>setOpen(!open,open);
  toggle.onclick=flip;close.onclick=()=>setOpen(false,true);clear.onclick=()=>pin(null);
  // Pause menu captures Escape at document level; the active modal owns it first.
  window.addEventListener('keydown',e=>{if(open&&e.code==='Escape')key(e);},true);
  function mapPoint(clientX,clientY){
    if(!map)return null;
    const {left,top,width,height}=big.getBoundingClientRect();
    return width&&height?map.world((clientX-left)*big.width/width,(clientY-top)*big.height/height):null;
  }
  function changeZoom(factor,at){
    if(!data?.bounds)return;
    const old=viewZoom,base=data.bounds;
    viewZoom=clamp(viewZoom*factor,1,4.5);
    if(viewZoom===1)viewCenter=null;
    else{
      const center=viewCenter||{x:(base.minX+base.maxX)/2,z:(base.minZ+base.maxZ)/2};
      viewCenter=finite(at)?{x:at.x+(center.x-at.x)*old/viewZoom,z:at.z+(center.z-at.z)*old/viewZoom}:center;
    }
    zoomIn.disabled=viewZoom>=4.5;zoomOut.disabled=viewZoom<=1;
    nextDraw=0;
  }
  zoomOut.disabled=true;
  zoomOut.onclick=()=>changeZoom(1/1.35);
  zoomIn.onclick=()=>changeZoom(1.35);
  big.addEventListener('wheel',e=>{
    e.preventDefault();changeZoom(e.deltaY<0?1.22:1/1.22,mapPoint(e.clientX,e.clientY));
  },{passive:false});
  big.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    if(mapPointers.size>=2)return;
    mapPointers.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false});
    if(mapPointers.size===2)for(const p of mapPointers.values())p.moved=true;
    big.setPointerCapture?.(e.pointerId);
  });
  big.addEventListener('pointermove',e=>{
    const f=mapPointers.get(e.pointerId);
    if(!f)return;
    const other=[...mapPointers].find(([id])=>id!==e.pointerId)?.[1];
    if(other){
      const before=Math.hypot(f.x-other.x,f.y-other.y),after=Math.hypot(e.clientX-other.x,e.clientY-other.y);
      if(before>10&&after>10)changeZoom(after/before,mapPoint((e.clientX+other.x)/2,(e.clientY+other.y)/2));
    }else if(viewZoom>1&&(f.moved||Math.hypot(e.clientX-f.startX,e.clientY-f.startY)>6)){
      const from=mapPoint(f.x,f.y),to=mapPoint(e.clientX,e.clientY);
      if(from&&to&&viewCenter){viewCenter.x+=from.x-to.x;viewCenter.z+=from.z-to.z;nextDraw=0;}
      f.moved=true;
    }else if(Math.hypot(e.clientX-f.startX,e.clientY-f.startY)>6)f.moved=true;
    f.x=e.clientX;f.y=e.clientY;
  });
  function releaseMapPointer(e){
    if(mapPointers.get(e.pointerId)?.moved)skipClickUntil=performance.now()+180;
    mapPointers.delete(e.pointerId);
  }
  big.addEventListener('pointerup',releaseMapPointer);
  big.addEventListener('pointercancel',releaseMapPointer);
  big.addEventListener('lostpointercapture',releaseMapPointer);
  big.onclick=e=>{
    if(performance.now()<skipClickUntil)return;
    const p=mapPoint(e.clientX,e.clientY);
    if(p){
      const limit=data?.bounds;
      if(limit&&(p.x<limit.minX||p.x>limit.maxX||p.z<limit.minZ||p.z>limit.maxZ))return;
      pin(p);
    }
  };
  root.addEventListener('keydown',e=>{
    if(!open||e.key!=='Tab')return;
    const tabbables=Array.from(panel.querySelectorAll('button:not([hidden])'));
    const first=tabbables[0],last=tabbables.at(-1);
    if((e.shiftKey&&document.activeElement===first)||(!e.shiftKey&&document.activeElement===last)){
      e.preventDefault();(e.shiftKey?last:first).focus();
    }
  });
  function key(event){
    const typing=event.target?.closest?.('input,textarea,select,[contenteditable="true"]');
    if(!typing&&((event.code==='KeyM'&&(open||canOpen()))||(open&&event.code==='Escape'))){
      event.preventDefault();event.stopImmediatePropagation();
      if(!event.repeat){
        if(event.code==='KeyM'&&event.shiftKey&&prefs.visible){compact=!compact;pref();}
        else setOpen(event.code==='Escape'?false:!open,open);
      }
      return true;
    }
    if(open){
      if(event.code!=='Tab'&&!(['Enter','Space'].includes(event.code)&&panel.contains(event.target)))event.preventDefault();
      return true;
    }
    return false;
  }
  function draw(canvas,p,detail){
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width||!height)return;
    const ratio=Math.min(1.5,devicePixelRatio||1),w=Math.round(width*ratio),h=Math.round(height*ratio);
    const mapSignature=[w,h,p.mode,Math.round(p.x*3),Math.round(p.z*3),Math.round((p.heading??p.yaw??0)*26),
      waypoint?.x,waypoint?.z,routeSerial,detail?viewZoom:1,detail&&viewCenter?.x,detail&&viewCenter?.z,
      p.terrain?.vegetation?.length,p.footprints?.length].join('|');
    if(paintStates.get(canvas)===mapSignature&&canvas.width===w&&canvas.height===h)return;
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const ctx=canvas.getContext('2d');if(!ctx)return;
    paintStates.set(canvas,mapSignature);
    const road=p.road,zoom=p.zoom??(p.mode==='vehicle'?96:48);
    const viewPadding=detail&&p.terrain?.ridges?.length?64:0;
    const whole={minX:p.bounds.minX-viewPadding,maxX:p.bounds.maxX+viewPadding,
      minZ:p.bounds.minZ-viewPadding,maxZ:p.bounds.maxZ+viewPadding};
    let b=detail?whole:{minX:p.x-zoom,maxX:p.x+zoom,minZ:p.z-zoom,maxZ:p.z+zoom};
    if(detail&&viewZoom>1&&viewCenter){
      const hx=(whole.maxX-whole.minX)/(2*viewZoom),hz=(whole.maxZ-whole.minZ)/(2*viewZoom);
      const cx=clamp(viewCenter.x,whole.minX+hx,whole.maxX-hx),cz=clamp(viewCenter.z,whole.minZ+hz,whole.maxZ-hz);
      viewCenter.x=cx;viewCenter.z=cz;
      b={minX:cx-hx,maxX:cx+hx,minZ:cz-hz,maxZ:cz+hz};
    }
    const proj=mapFrame(b,w,h);
    if(detail)map=proj;
    ctx.fillStyle='#bfa277';ctx.fillRect(0,0,w,h);
    const terrainRender={ctx,p,proj,bounds:b,width:w,height:h,ratio,detail};
    paintWorldMapTerrain(terrainRender);
    const poly=(pts,fill,stroke)=>{
      if(pts.length<3)return;
      ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);
      for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i].x,pts[i].y);
      ctx.closePath();ctx.fillStyle=fill;ctx.fill();
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke();}
    };
    const line=(a,b,color,width,dash=[])=>{
      const f=proj.point(a),t=proj.point(b);ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;
      ctx.setLineDash(dash);ctx.moveTo(f.x,f.y);ctx.lineTo(t.x,t.y);ctx.stroke();ctx.setLineDash([]);
    };
    // The road and building volumes are projected from the same world coordinates.
    // There is no second WebGL scene, material compilation, or extra asset download.
    if(road&&[road.west,road.east,road.z].every(Number.isFinite)){
      const half=(road.width||12)/2;
      const quad=(z0,z1)=>[{x:road.west,z:z0},{x:road.east,z:z0},{x:road.east,z:z1},{x:road.west,z:z1}].map(q=>proj.point(q));
      poly(quad(road.z-half-.9,road.z+half+.9),'#e6c996');
      poly(quad(road.z-half,road.z+half),'#67635a');
      line({x:road.west,z:road.z},{x:road.east,z:road.z},'#e0d8b8',Math.max(1,proj.scale*.14),[5*ratio,5*ratio]);
    }
    paintWorldMapVegetation(terrainRender);
    const physical=p.footprints?.length?p.footprints:(p.landmarks||[]).filter(q=>finite(q)&&fallbackShapes[q.id]).map(q=>({...q,...fallbackShapes[q.id]}));
    const shapes=physical.filter(q=>finite(q)&&q.width>0&&q.depth>0&&q.height>0&&
      (detail||Math.abs(q.x-p.x)<zoom*1.65&&Math.abs(q.z-p.z)<zoom*1.65))
      .map(q=>({q,sort:proj.point(q).y})).sort((a,b)=>a.sort-b.sort);
    for(const {q} of shapes){
      const corners=mapBuildingCorners(q),base=corners.map(c=>proj.point(c)),roof=corners.map(c=>proj.point(c,q.height));
      const [top,side,front]=themes[q.tone]||themes.default;
      const faces=base.map((f,i)=>{
        const j=(i+1)%base.length;
        return {points:[f,base[j],roof[j],roof[i]],depth:(f.y+base[j].y)/2,color:i%2?side:front};
      }).sort((a,b)=>a.depth-b.depth);
      for(const f of faces)poly(f.points,f.color,'#69584655');
      poly(roof,top,'#69584699');
    }
    if(waypoint&&navigation?.route){
      const {route,tracker}=navigation;
      const segments=route.segments.slice(tracker.index);
      const first=segments[0];
      if(first&&tracker.offset>1.5){
        const weight=clamp((tracker.progress-first.start)/first.length,0,1);
        const routePoint={x:first.a.x+(first.b.x-first.a.x)*weight,z:first.a.z+(first.b.z-first.a.z)*weight};
        line(p,routePoint,'#253849',4*ratio,[]);line(p,routePoint,'#89bbf6',2*ratio,[4*ratio,3*ratio]);
      }
      for(let i=0;i<segments.length;i++){
        const step=segments[i],weight=i===0?clamp((tracker.progress-step.start)/step.length,0,1):0;
        const a={x:step.a.x+(step.b.x-step.a.x)*weight,z:step.a.z+(step.b.z-step.a.z)*weight};
        line(a,step.b,'#263947',5.8*ratio,[]);
        line(a,step.b,'#63acf3',3.5*ratio,step.road?[]:[5*ratio,2.5*ratio]);
      }
    }else if(waypoint)line(p,waypoint,'#63acf3',2.5*ratio,[5,4]);
    const mark=(pt,color,r)=>{
      const v=proj.point(pt);ctx.beginPath();ctx.arc(v.x,v.y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
      ctx.lineWidth=1.3*ratio;ctx.strokeStyle='#332b23';ctx.stroke();return v;
    };
    const labels=[];
    for(const pt of p.landmarks||[]){
      if(!finite(pt))continue;
      const v=mark(pt,pt.color||'#91e2bd',(detail?4:3)*ratio);
      if(detail){
        ctx.font='700 '+Math.round(12*ratio)+'px system-ui';ctx.textBaseline='middle';
        const tw=ctx.measureText(pt.label).width, lx=clamp(v.x+8*ratio,3,w-tw-4);
        let ly=clamp(v.y-10*ratio,9*ratio,h-9*ratio);
        for(let attempt=0;attempt<4&&labels.some(o=>lx<o.x+o.w+5&&lx+tw+5>o.x&&Math.abs(ly-o.y)<15*ratio);attempt++)ly=clamp(ly+(attempt%2?-1:1)*17*ratio*(attempt+1),9*ratio,h-9*ratio);
        labels.push({x:lx,y:ly,w:tw});ctx.lineWidth=3*ratio;ctx.strokeStyle='#362b23';ctx.strokeText(pt.label,lx,ly);
        ctx.fillStyle='#fff5de';ctx.fillText(pt.label,lx,ly);
      }
    }
    if(waypoint)mark(navigation?.route.target||waypoint,'#ffd26f',4*ratio);
    const v=proj.point(p),heading=Number.isFinite(p.heading)?p.heading:(p.yaw||0);
    ctx.save();ctx.translate(v.x,v.y);ctx.scale(ratio,ratio);
    // Small forward cone is independent of the symbol; the pedestrian stays legible upright.
    ctx.save();ctx.rotate(mapIconHeading(heading));poly([{x:0,y:-18},{x:7,y:-6},{x:-7,y:-6}],'#d1f8f0bb');ctx.restore();
    ctx.beginPath();ctx.arc(0,0,p.mode==='vehicle'?10:9,0,Math.PI*2);ctx.fillStyle='#203638';ctx.fill();ctx.strokeStyle='#fcf4dc';ctx.lineWidth=1.2;ctx.stroke();
    if(p.mode==='vehicle'){
      ctx.rotate(mapIconHeading(heading));ctx.fillStyle='#8be1cd';ctx.beginPath();if(ctx.roundRect)ctx.roundRect(-4.5,-7,9,14,2.6);else ctx.rect(-4.5,-7,9,14);
      ctx.fill();
      ctx.fillStyle='#285051';ctx.fillRect(-3,-3.9,6,2.1);ctx.fillRect(-3,3.3,6,1.3);
      ctx.fillStyle='#fff0b6';ctx.fillRect(-3.4,-6.5,1.7,1.5);ctx.fillRect(1.7,-6.5,1.7,1.5);
    }else{
      ctx.fillStyle='#ddf9ee';ctx.beginPath();ctx.arc(0,-4.4,2.1,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#ddf9ee';ctx.lineWidth=1.6;ctx.lineCap='round';ctx.beginPath();
      ctx.moveTo(-3.4,0);ctx.lineTo(0,-1.6);ctx.lineTo(3.2,.2);ctx.moveTo(0,-1.3);ctx.lineTo(0,2.1);
      ctx.lineTo(-2.8,5.7);ctx.moveTo(0,2.1);ctx.lineTo(2.8,5.7);ctx.stroke();
    }
    ctx.restore();
    if(!detail){
      const q=mapIconHeading(0);ctx.save();ctx.translate(w-11*ratio,12*ratio);ctx.scale(ratio,ratio);
      ctx.font='700 8px system-ui';ctx.textAlign='center';ctx.fillStyle='#3a3025';ctx.fillText('K',0,0);
      ctx.translate(0,6);ctx.rotate(q);poly([{x:0,y:-3},{x:2.5,y:2},{x:-2.5,y:2}],'#3a3025');ctx.restore();
    }
  }
  function tick(now=performance.now()){
    const usable=canOpen();
    if(!fromMenu&&!usable){
      if(open)setOpen(false,false);
      if(!root.hidden)root.hidden=true;return;
    }
    if(root.hidden&& (prefs.visible||fromMenu||open))root.hidden=false;
    if(!open&&!prefs.visible&&!root.hidden)root.hidden=true;
    if(now<nextDraw||(!open&&(!prefs.visible||compact)&&!waypoint&&!arrivalUntil))return;
    nextDraw=now+125;
    const snap=sample?.();if(!finite(snap)||!snap.bounds)return;
    data=snap;
    if(waypoint){
      if(!navigation||navigation.route.mode!==snap.mode)resetNavigation(snap,Boolean(navigation),now);
      if(navigation){
        const n=navigation;
        n.tracker=worldMapRouteProgress(n.route,snap,n.tracker.progress);
        const target=n.route.target;
        if(usable&&waypointReached(snap,target,snap.mode==='vehicle'?8:5))pin(null,'Hedef',true);
        else{
          const off=n.tracker.offset>(snap.mode==='vehicle'?14:9);
          if(!off||!usable)n.offSince=0;else if(!n.offSince)n.offSince=now;
          if(n.offSince&&now-n.offSince>1650&&now-n.rebuiltAt>7200){
            resetNavigation(snap,true,now);say('off-route','Rota güncellendi.','start');
          }
          const d=worldMapDirections(navigation.route,navigation.tracker,snap);
          hint=d.text;
          const cue=d.leg+':'+d.cue;
          if(usable&&now-navigation.rebuiltAt>2200&&cue!==navigation.lastCue){
            const priority=['left','right','u-turn'].includes(d.cue)?'urgent':'normal';
            say(d.cue,d.text,priority,cue);navigation.lastCue=cue;
          }
        }
      }
    }else if(arrivalUntil&&now>=arrivalUntil){
      arrivalUntil=0;status.textContent='Haritadan bir hedef seç.';
    }
    const remaining=navigation?.tracker.remaining;
    const written=waypoint&&Number.isFinite(remaining)?worldMapDistanceText(remaining):waypoint?worldMapDistanceText(Math.hypot(snap.x-waypoint.x,snap.z-waypoint.z)):'';
    if(distance.textContent!==written)distance.textContent=written;
    const navText=waypoint?hint:arrivalUntil?'Hedefine vardın.':'';
    if(navHint.textContent!==navText)navHint.textContent=navText;
    navHint.hidden=!navText;
    if(waypoint){
      const statusText='Hedef: '+waypoint.label+(written?' · '+written:'')+(hint?' · '+hint:'');
      if(status.textContent!==statusText)status.textContent=statusText;
    }
    if(open){updateLegends();draw(big,snap,true);}
    else if(prefs.visible&&!compact)draw(mini,snap,false);
  }
  return {tick,key,isExpanded:()=>open,openFromMenu:()=>setOpen(true,false,true),clearWaypoint:()=>pin(null)};
}
