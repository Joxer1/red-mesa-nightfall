const line=(intent,label,key,variant=0,mood='happy')=>Object.freeze({intent,label,key,variant,mood});
const OPTIONS=Object.freeze({
  shop:Object.freeze([
    line('welcome-shop','Hoş geldiniz, buyurun.', 'npc_greet',0),
    line('enjoy-shopping','Rahatça bakın, acele yok.', 'npc_happy',0),
    line('thanks-visit','Bir şeye ihtiyacınız olursa buradayım.', 'npc_happy',1),
  ]),
  cashier:Object.freeze([
    line('cashier-shift','Kolay gelsin, iyi vardiyalar.', 'npc_happy',0),
    line('thanks-checkout','Müşterilerle ilgilendiğin için sağ ol.', 'npc_happy',1),
    line('cashier-praise','Kasayı iyi toparladın!', 'npc_happy',2),
  ]),
  'pump-worker':Object.freeze([
    line('pump-shift','Pompada kolay gelsin.', 'npc_happy',0),
    line('thanks-fuel','Yakıt işi için eline sağlık.', 'npc_happy',1),
    line('pump-praise','Pompaları iyi idare ediyorsun!', 'npc_happy',2),
  ]),
  'fuel-driver':Object.freeze([
    line('welcome-driver','İstasyona hoş geldiniz!', 'npc_greet'),
    line('thanks','İstasyonumuzu seçtiğiniz için sağ olun.', 'fuel_thanks'),
    line('safe-trip','İyi yolculuklar, dikkatli sürün.', 'npc_bye',1),
  ]),
  courier:Object.freeze([
    line('delivery-welcome','Teslimat için hoş geldin.', 'npc_greet'),
    line('thanks-delivery','Kolileri getirdiğin için sağ ol.', 'npc_thanks'),
    line('rude','Biraz daha hızlı olabilir misin?', 'courier_request',0,'annoyed'),
  ]),
});
const EMPTY=Object.freeze([]);
export function validNpcTalkTarget(key){
  return typeof key==='string'&&key.length<=96&&/^(?:cashier|courier|shop:[a-z0-9_-]+|pump-worker:[a-z0-9_-]+|fuel-driver:[a-z0-9_-]+)$/i.test(key);
}
export function npcTalkOptions(target){
  if(!validNpcTalkTarget(target))return EMPTY;
  return OPTIONS[target.split(':',1)[0].toLowerCase()]||EMPTY;
}
export function npcTalkLine(target,intent){
  if(typeof intent!=='string'||intent.length>32)return null;
  return npcTalkOptions(target).find(line=>line.intent===intent)||null;
}
export function npcTalkRequest(target,intent){
  return npcTalkLine(target,intent)?{target,intent}:null;
}
export function npcReactionFrame(mood,elapsed){
  const t=Math.max(0,Math.min(1,elapsed/1450));
  const attack=Math.min(1,t*9),fade=Math.min(1,(1-t)*5);
  const amount=attack*fade;
  return mood==='annoyed'
    ?{pitch:-.10*amount,yaw:Math.sin(t*Math.PI*6.5)*.39*amount,roll:.08*amount}
    :{pitch:Math.sin(t*Math.PI*5)*.22*amount,yaw:0,roll:.07*amount};
}
const css=`
#npc-talk-launch{position:fixed;display:none;z-index:10;left:max(12px,env(safe-area-inset-left));top:max(42px,calc(env(safe-area-inset-top) + 37px));margin:0;min-height:36px;padding:5px 10px;color:#f4dcae;border:1px solid #a47c51;background:#21170fea;border-radius:6px;touch-action:manipulation;font:700 12px system-ui}
#npc-talk-launch[data-near]:not([hidden]){display:block}
#npc-talk-panel{position:fixed;z-index:14;top:50%;left:50%;transform:translate(-50%,-50%);width:min(440px,78vw);max-height:86dvh;overflow:auto;padding:10px 13px;background:#17130ff8;color:#f5e1b8;border:1px solid #a17b57;border-radius:8px;box-shadow:0 6px 30px #0008;font:500 13px/1.45 system-ui;touch-action:manipulation}
#npc-talk-panel header,#npc-talk-panel .npct-options{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:4px 0}
#npc-talk-panel header{justify-content:space-between}#npc-talk-panel p{margin:.3rem 0}
#npc-talk-panel button{margin:0;padding:5px 10px;min-height:34px;border:1px solid #9a7754;border-radius:5px;color:#f7e2bf;background:#352619;touch-action:manipulation;font:650 12px system-ui}
#npc-talk-panel .npct-status{min-height:1.45em}
@media (pointer:coarse){#npc-talk-launch{min-height:40px}}
`;
export function mountNpcTalk({chooseTarget,send,onOpen=()=>{},onClose=()=>{}}){
  if(!document.querySelector('#npc-talk-css')){
    const style=document.createElement('style');style.id='npc-talk-css';style.textContent=css;document.head.append(style);
  }
  const launch=document.createElement('button');
  launch.type='button';launch.id='npc-talk-launch';launch.hidden=true;
  launch.textContent='REPLİKLER';launch.setAttribute('aria-label','Yakındaki karakterin hazır replikleri (B)');launch.setAttribute('aria-keyshortcuts','B');
  const panel=document.createElement('section');
  panel.id='npc-talk-panel';panel.hidden=true;panel.setAttribute('aria-label','Hazır NPC replikleri');
  panel.innerHTML='<header><strong>Hazır replikler</strong><button class="npct-close" type="button">Kapat</button></header><div class="npct-options"></div><p class="npct-status" role="status"></p>';
  document.body.append(launch,panel);
  const label=panel.querySelector('strong'),status=panel.querySelector('.npct-status'),options=panel.querySelector('.npct-options');
  let chosen=null;
  function submit(intent){
    if(!chosen||!npcTalkRequest(chosen.key,intent)||!send(chosen.key,intent)){
      status.textContent='Karaktere yaklaş ve yeniden dene.';return;
    }
    close();
  }
  function open(){
    if(!panel.hidden)return false;
    const target=chooseTarget(),lines=npcTalkOptions(target?.key);
    if(!lines.length)return false;
    chosen=target;
    label.textContent=chosen.label+' · Ne söylemek istersin?';status.textContent='';
    options.replaceChildren(...lines.map(line=>{
      const button=document.createElement('button');
      button.type='button';button.dataset.intent=line.intent;button.textContent=line.label;
      button.onclick=()=>submit(line.intent);
      return button;
    }));
    panel.hidden=false;launch.hidden=true;onOpen();
    options.firstElementChild?.focus({preventScroll:true});
    return true;
  }
  function close(relock=true){
    if(panel.hidden)return;
    const focus=panel.contains(document.activeElement)?document.activeElement:null;
    panel.hidden=true;chosen=null;options.replaceChildren();focus?.blur();if(relock)onClose();
  }
  launch.onclick=open;panel.querySelector('.npct-close').onclick=()=>close();
  panel.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){e.preventDefault();close();}});
  panel.addEventListener('keyup',e=>e.stopPropagation());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)close(false);});
  window.addEventListener('pagehide',()=>close(false));
  return {isOpen:()=>!panel.hidden,open,close,
    availability(value){launch.toggleAttribute('data-near',!!value);launch.hidden=!value||!panel.hidden;}};
}
