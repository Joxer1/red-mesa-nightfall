const css=new URL('./assets/station-scenery/world-minimap.css',import.meta.url);
const finite=point=>Number.isFinite(point?.x)&&Number.isFinite(point?.z);
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const KEY='son-cikis-world-map-v1';
export function mapFrame(bounds,w,h){
  const pad=15,scale=Math.min((w-2*pad)/Math.max(1,bounds.maxX-bounds.minX),(h-2*pad)/Math.max(1,bounds.maxZ-bounds.minZ));
  const cx=(bounds.minX+bounds.maxX)/2,cz=(bounds.minZ+bounds.maxZ)/2;
  return {
    point:({x,z})=>({x:(x-cx)*scale+w/2,y:(z-cz)*scale+h/2}),
    world:(x,y)=>({x:clamp((x-w/2)/scale+cx,bounds.minX,bounds.maxX),z:clamp((y-h/2)/scale+cz,bounds.minZ,bounds.maxZ)}),
    scale,
  };
}
export const waypointReached=(p,w,r=8)=>finite(p)&&finite(w)&&Math.hypot(p.x-w.x,p.z-w.z)<=r;
export function createWorldMinimap({sample,canOpen=()=>true,onOpen,onClose,settingsMount}={}){
  let prefs={visible:false,size:'normal'},open=false,waypoint=null,nextDraw=0,data,map,returnFocus;
  try{
    const saved=JSON.parse(localStorage.getItem(KEY));
    if(saved){prefs.visible=saved.visible===true;prefs.size=saved.size==='wide'?'wide':'normal';}
  }catch{}
  const store=()=>{try{localStorage.setItem(KEY,JSON.stringify(prefs));}catch{}};
  const el=(tag,cls='',str='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=str;return n;};
  const button=(str,cls='')=>{const n=el('button',cls,str);n.type='button';return n;};
  const link=el('link');link.rel='stylesheet';link.href=css;document.head.append(link);
  const root=el('aside','world-map');root.hidden=true;
  const toggle=button('Harita','world-map-toggle');toggle.title='Harita (M)';toggle.setAttribute('aria-expanded','false');
  const mini=el('canvas','world-map-mini'),distance=el('span','world-map-distance');mini.setAttribute('aria-hidden','true');
  const panel=el('section','world-map-panel');panel.hidden=true;
  panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Dünya haritası');
  const head=el('header');head.append(el('strong','','Dünya haritası'));const close=button('Kapat');head.append(close);
  const big=el('canvas','world-map-big');big.setAttribute('aria-label','Bir hedef işaretlemek için haritaya dokun');
  const legends=el('div','world-map-legends');
  const status=el('span','world-map-status');status.setAttribute('aria-live','polite');
  const clear=button('Hedefi kaldır');clear.hidden=true;
  const foot=el('footer');foot.append(status,clear);
  panel.append(head,big,legends,foot);root.append(toggle,mini,distance,panel);document.body.append(root);
  for(const name of ['pointerdown','pointerup','contextmenu','wheel']){
    root.addEventListener(name,e=>{if(name==='contextmenu')e.preventDefault();e.stopPropagation();});
  }
  const setting=el('div','world-map-settings'),show=el('input'),size=el('select');
  show.type='checkbox';show.checked=prefs.visible;
  for(const [value,label] of [['normal','Normal'],['wide','Büyük']]){const opt=el('option','',label);opt.value=value;size.append(opt);}
  size.value=prefs.size;
  const showLabel=el('label');showLabel.append(show,' Mini haritayı göster');const sizeLabel=el('label');sizeLabel.append('Harita boyutu ',size);
  setting.append(showLabel,sizeLabel);settingsMount?.append(setting);
  function pref(){root.dataset.mini=String(prefs.visible);root.dataset.size=prefs.size;mini.hidden=!prefs.visible;nextDraw=0;}
  show.onchange=()=>{prefs.visible=show.checked;store();pref();};
  size.onchange=()=>{prefs.size=size.value;store();pref();};
  pref();
  function pin(p,label='Hedef'){
    waypoint=finite(p)?{x:p.x,z:p.z,label}:null;
    clear.hidden=!waypoint;status.textContent=waypoint?'Hedef: '+waypoint.label:'Haritadan bir hedef seç.';nextDraw=0;
  }
  function updateLegends(){
    const locations=(data?.landmarks||[]).filter(finite);
    const stamp=locations.map(p=>p.id+':'+p.x+':'+p.z).join('|');
    if(legends.dataset.stamp===stamp)return;
    legends.dataset.stamp=stamp;legends.replaceChildren(...locations.map(p=>{
      const n=button(p.label);n.onclick=()=>pin(p,p.label);return n;
    }));
  }
  function setOpen(value,focusGame=false){
    if(value===open||(value&&!canOpen()))return;
    open=value;panel.hidden=!open;root.dataset.open=String(open);toggle.setAttribute('aria-expanded',String(open));nextDraw=0;
    if(open){returnFocus=document.activeElement;onOpen?.();updateLegends();close.focus({preventScroll:true});}
    else{if(returnFocus&&root.contains(returnFocus))returnFocus.focus({preventScroll:true});onClose?.(focusGame);}
  }
  const flip=()=>setOpen(!open,open);
  toggle.onclick=flip;close.onclick=()=>setOpen(false,true);clear.onclick=()=>pin(null);
  big.onclick=e=>{
    if(!map)return;
    const {left,top,width,height}=big.getBoundingClientRect();
    if(width&&height)pin(map.world((e.clientX-left)*big.width/width,(e.clientY-top)*big.height/height));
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
      if(!event.repeat)setOpen(event.code==='Escape'?false:!open,open);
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
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const ctx=canvas.getContext('2d');if(!ctx)return;
    const r=p.road,miniScale=p.zoom??72;
    const b=detail?p.bounds:{minX:p.x-miniScale,maxX:p.x+miniScale,minZ:p.z-miniScale/2,maxZ:p.z+miniScale/2};
    const proj=mapFrame(b,w,h);
    if(detail)map=proj;
    ctx.fillStyle='#24222a';ctx.fillRect(0,0,w,h);
    const line=(a,b,color,width,dash=[])=>{
      if(!finite(a)||!finite(b))return;
      const f=proj.point(a),t=proj.point(b);ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;
      ctx.setLineDash(dash);ctx.moveTo(f.x,f.y);ctx.lineTo(t.x,t.y);ctx.stroke();ctx.setLineDash([]);
    };
    if(r&&[r.west,r.east,r.z].every(Number.isFinite)){
      const a={x:r.west,z:r.z},b={x:r.east,z:r.z};
      line(a,b,'#4d4b56',Math.max(5,(r.width||12)*proj.scale));
      line(a,b,'#74717b',1,[6,6]);
    }
    if(waypoint)line(p,waypoint,'#ffbd64',2,[5,4]);
    const mark=(pt,color,r)=>{const v=proj.point(pt);ctx.beginPath();ctx.arc(v.x,v.y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();return v;};
    for(const pt of p.landmarks||[]){
      if(!finite(pt))continue;
      const v=mark(pt,pt.color||'#87cfb0',(detail?4:3.5)*ratio);
      if(detail){
        ctx.font='600 '+Math.round(12*ratio)+'px system-ui';ctx.textBaseline='middle';const tw=ctx.measureText(pt.label).width;
        ctx.fillStyle='#eae4de';ctx.fillText(pt.label,clamp(v.x+7*ratio,2,w-tw-3),clamp(v.y-11*ratio,8,h-8));
      }
    }
    if(waypoint)mark(waypoint,'#ffbd64',4*ratio);
    const v=proj.point(p);
    ctx.save();ctx.translate(v.x,v.y);ctx.scale(ratio,ratio);ctx.rotate(-(p.yaw||0));ctx.beginPath();
    ctx.moveTo(0,-8);ctx.lineTo(6,6);ctx.lineTo(0,3);ctx.lineTo(-6,6);ctx.closePath();
    ctx.fillStyle='#f6f6ff';ctx.strokeStyle='#282739';ctx.lineWidth=1.4;ctx.stroke();ctx.fill();ctx.restore();
  }
  function tick(now=performance.now()){
    if(!canOpen()){
      if(open)setOpen(false,false);
      if(!root.hidden)root.hidden=true;return;
    }
    if(root.hidden)root.hidden=false;
    if(now<nextDraw||(!open&&!prefs.visible&&!waypoint))return;
    nextDraw=now+125;
    const snap=sample?.();if(!finite(snap)||!snap.bounds)return;
    data=snap;
    if(waypointReached(snap,waypoint)){pin(null);status.textContent='Hedefe ulaştın.';}
    const written=waypoint?Math.round(Math.hypot(snap.x-waypoint.x,snap.z-waypoint.z))+' m':'';
    if(distance.textContent!==written)distance.textContent=written;
    if(open){updateLegends();draw(big,snap,true);}
    else if(prefs.visible)draw(mini,snap,false);
  }
  return {tick,key,isExpanded:()=>open,clearWaypoint:()=>pin(null)};
}
