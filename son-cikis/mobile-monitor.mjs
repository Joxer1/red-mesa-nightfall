// The in-world meshes still drive seating and remote touch animation. Draw
// the operator's screen in device pixels, independent of the WebGL budget.
export function displayPixels(w,h,dpr){
  const ratio=Math.min(Math.max(1,dpr||1),4096/Math.max(1,w,h),Math.sqrt(5000000/Math.max(1,w*h)));
  return [Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio))];
}
export function displayUV(rect,x,y){
  if(!(rect.width>0&&rect.height>0))return null;
  const u=(x-rect.left)/rect.width,v=(y-rect.top)/rect.height;
  return u>=0&&v>=0&&u<=1&&v<=1?{x:u,y:1-v}:null;
}
const W=1080,H=520;
export function paintPhonePos(ctx,{order,waiting,customer,change,error,money,busy}){
  const buttons=[],items=(order||waiting)?.scanItems||[],n=order?.scanned||0;
  const ready=!!order&&items.length>0&&n>=items.length;
  const ink='#fff3d9',muted='#c3d5cc',gold='#ffd38b',green='#b0e2bb';
  const stretch=ctx.getTransform().d/ctx.getTransform().a;
  function box(x,y,w,h,color,r=10){
    ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  }
  function text(value,x,y,size,color=ink,max=500,align='left',weight=650){
    ctx.save();ctx.translate(x,y);ctx.scale(stretch,1);
    ctx.font=weight+' '+size+'px system-ui,sans-serif';ctx.textAlign=align;ctx.textBaseline='middle';
    ctx.fillStyle=color;ctx.fillText(String(value),0,0,max/stretch);ctx.restore();
  }
  function button(x,y,w,h,label,action,value,primary=false){
    box(x,y,w,h,primary?green:'#344e45');
    text(label,x+w/2,y+h/2,21,primary?'#10291e':ink,w-14,'center',750);
    buttons.push({x,y,w,h,action,value});
  }
  ctx.fillStyle='#0e1816';ctx.fillRect(0,0,W,H);
  box(0,0,W,74,'#1e302b',0);
  text('RED MESA  /  POS',24,38,29,ink,294);
  text(busy?'KASİYER İŞLEMDE':ready?'ÖDEME HAZIR':order?'OKUTULUYOR':waiting?'KASA HAZIR':'BEKLEMEDE',884,38,19,green,200,'right');
  button(906,10,154,54,'GERİ DÖN','zoomOut');
  if(!order&&!waiting){
    box(20,94,1040,406,'#192924');
    text('Kasa açık',540,260,44,gold,800,'center');
    text('Sıradaki müşteri bekleniyor.',540,315,25,muted,840,'center',500);
    text('Barkod okuyucu hazır',540,447,20,green,600,'center');
    return buttons;
  }
  box(20,92,488,408,'#1b2a26');
  text(customer||'Müşteri',40,126,25,ink,270);
  text(n+' / '+items.length+' ürün',488,126,20,green,162,'right');
  // An out-of-order scan must never push an unscanned item off the screen.
  const pending=items.findIndex(item=>!item.scanned);
  const start=Math.max(0,Math.min(pending<0?items.length-5:pending,items.length-5));
  for(const [i,item] of items.slice(start,start+5).entries()){
    const y=161+60*i;
    box(33,y,462,54,item.scanned?'#233932':'#30443e',7);
    text((item.scanned?'✓  ':'')+item.label,48,y+27,22,item.scanned?green:ink,305);
    text(money(item.price),481,y+27,22,gold,118,'right');
    if(!item.scanned&&!busy)buttons.push({x:33,y,w:462,h:54,action:'scan',index:start+i,item});
  }
  text(ready?'Tüm ürünler okutuldu':'Okutmak için ürüne dokun',40,478,19,muted,446);
  box(526,92,534,408,'#1b2a26');
  const lines=[['Okutulan tutar',order?.scannedTotal||0],['Sipariş toplamı',(order||waiting).total],['Müşterinin verdiği',(order||waiting).paid]];
  if(ready)lines.push(['Verilecek para üstü',order.change],['Girilen para üstü',change]);
  for(const [i,[key,val]] of lines.entries()){
    const y=122+i*39;
    if(i===4)box(538,y-19,510,38,'#30483d',6);
    text(key,552,y,22,i<3?muted:ink,295);
    text(money(val||0),1032,y,24,i===4?green:gold,175,'right');
  }
  if(error)text(error,552,321,20,'#ffb59b',480);
  if(ready&&!busy){
    [1,5,10,20,50].forEach((value,i)=>button(540+i*102,346,94,57,'+'+value+' TL','cash',value));
    button(540,417,142,65,'SIFIRLA','reset');
    button(694,417,352,65,'PARA ÜSTÜNÜ VER','pay',undefined,change===order.change);
  }else if(!error)text(busy?'Kasiyer işlem yapıyor':'Ürünler okutulunca ödeme açılır.',793,385,22,muted,486,'center');
  return buttons;
}

export function createPhoneDisplay({onTap}){
  const panel=document.createElement('div'),canvas=document.createElement('canvas');
  panel.id='phone-display';panel.hidden=true;panel.append(canvas);document.body.append(panel);
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx){panel.remove();return null;}
  let kind=null,paint=null,buttons=[],press=null;
  function redraw(){
    if(!kind||!paint||!ctx||innerHeight>innerWidth)return;
    const {width,height}=canvas.getBoundingClientRect();
    if(!width||!height)return;
    const [w,h]=displayPixels(width,height,devicePixelRatio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;press=null;}
    ctx.setTransform(w/(kind==='depot'?1024:W),0,0,h/(kind==='depot'?768:H),0,0);
    buttons=paint(ctx);
  }
  function open(next){
    if(next===kind)return;
    kind=next;paint=press=null;buttons=[];panel.hidden=!kind;
    if(!kind){canvas.width=canvas.height=1;return;}
    canvas.setAttribute('aria-label',kind==='depot'?'Depo bilgisayarı':'Kasa ekranı');
  }
  function hit(e){
    const uv=displayUV(canvas.getBoundingClientRect(),e.clientX,e.clientY);
    if(!uv)return null;
    const x=uv.x*(kind==='depot'?1024:W),y=(1-uv.y)*(kind==='depot'?768:H);
    const button=buttons.find(b=>x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h);
    return button&&{button,uv};
  }
  canvas.addEventListener('pointerdown',e=>{
    e.preventDefault();
    if(!e.isPrimary||e.button!==0){press=null;return;}
    const pick=hit(e);
    if(!pick)return;
    canvas.setPointerCapture(e.pointerId);
    press={id:e.pointerId,x:e.clientX,y:e.clientY,button:pick.button};
  });
  canvas.addEventListener('pointerup',e=>{
    const down=press;press=null;
    if(!down||down.id!==e.pointerId||Math.hypot(down.x-e.clientX,down.y-e.clientY)>18)return;
    const pick=hit(e);if(!pick)return;
    const b=pick.button;
    if(['action','id','value','delta','item'].some(k=>b[k]!==down.button[k]))return;
    onTap(kind,b);
  });
  for(const name of ['lostpointercapture','pointercancel','contextmenu'])canvas.addEventListener(name,e=>{press=null;e.preventDefault();});
  if(typeof ResizeObserver==='function')new ResizeObserver(redraw).observe(canvas);
  else window.addEventListener('resize',redraw);
  return {open,redraw,visible:()=>!!kind&&!!ctx&&!panel.hidden,draw(name,fn){if(name!==kind)return;paint=fn;redraw();}};
}
