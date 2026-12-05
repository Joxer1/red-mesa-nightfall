export const NPC_TALK_LINES=Object.freeze({
  greet:{key:'npc_greet',text:'Merhaba, hoş geldin!',mood:'happy'},
  thanks:{key:'npc_thanks',text:'Rica ederim, kolay gelsin!',mood:'happy'},
  pleasant:{key:'npc_pleasant',text:'Sağ ol! Bunu duymak güzel.',mood:'happy'},
  rude:{key:'npc_rude',text:'Biraz daha sakin konuşur musun?',mood:'annoyed'}
});
export function classifyNpcPhrase(value){
  if(typeof value!=='string')return null;
  // Match Turkish keyboard, ASCII fallback and browser transcripts without changing display text.
  const words=value.slice(0,240).normalize('NFC').toLocaleLowerCase('tr')
    .normalize('NFD').replace(/\p{M}/gu,'').replace(/ı/g,'i')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  if(/(?:^| )(?:aptal|salak|gerizekali|defol|sus|lanet|siktir)(?: |$)|(?:^| )(?:cekil|cabuk ol|acele et)(?: |$)/u.test(words))return 'rude';
  if(/(?:^| )(?:tesekkur\p{L}*|sag ol\p{L}*|sagol\p{L}*|eyvallah)(?: |$)/u.test(words))return 'thanks';
  if(/(?:^| )(?:kolay gelsin|iyi calismalar|iyi is|cok guzel|harika|harikasin|mukemmel|aferin)(?: |$)/u.test(words))return 'pleasant';
  if(/(?:^| )(?:merhaba|selam|selamun aleykum|gunaydin|iyi gunler|iyi aksamlar|nasilsin|buyurun)(?: |$)/u.test(words))return 'greet';
  return null;
}
export function validNpcTalkTarget(key){
  return typeof key==='string'&&key.length<=96&&/^(?:cashier|shop:[a-z0-9_-]+|pump-worker:[a-z0-9_-]+|fuel-driver:[a-z0-9_-]+)$/i.test(key);
}
export const npcTalkIntent=value=>typeof value==='string'&&Object.hasOwn(NPC_TALK_LINES,value);
export function npcTalkRequest(target,intent){
  return validNpcTalkTarget(target)&&npcTalkIntent(intent)?{target,intent}:null;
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
#npc-talk-panel header,#npc-talk-panel form,#npc-talk-panel .npct-options{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:4px 0}
#npc-talk-panel header{justify-content:space-between}#npc-talk-panel p{margin:.3rem 0}
#npc-talk-panel button{margin:0;padding:5px 10px;min-height:34px;border:1px solid #9a7754;border-radius:5px;color:#f7e2bf;background:#352619;touch-action:manipulation;font:650 12px system-ui}
#npc-talk-panel button[aria-pressed=true]{background:#7b4233}
#npc-talk-panel form input{flex:1;min-width:100px;color:#f7e2bf;background:#0d0c0a;border:1px solid #73614a;padding:6px 8px;border-radius:5px;font:inherit}
#npc-talk-panel .npct-room-opt:not([hidden]){display:block;border:1px solid #9a7754;padding:5px 7px;margin:5px 0;border-radius:5px;font-size:.9em}
#npc-talk-panel .npct-room-opt input{vertical-align:middle}
#npc-talk-panel .npct-note{color:#d8c7a8;font-size:.9em}
#npc-talk-panel .npct-status{min-height:1.45em}
#npc-talk-reaction{z-index:11;position:fixed;transform:translate(-50%,-108%);padding:4px 8px;border-radius:6px;background:#261d13ef;color:#ffe6b7;border:1px solid #b18e63;max-width:min(58vw,350px);text-align:center;pointer-events:none;font:650 clamp(11px,1.6vw,15px)/1.25 system-ui}
@media (pointer:coarse){#npc-talk-launch{min-height:40px}}
`;
export function mountNpcTalk({chooseTarget,send,onOpen=()=>{},onClose=()=>{},canListen=()=>true,onPhrase=()=>false,onListening=()=>{},onRoomConsent=()=>{}}){
  const style=document.createElement('style');style.textContent=css;document.head.append(style);
  const launch=document.createElement('button');
  launch.type='button';launch.id='npc-talk-launch';launch.hidden=true;
  launch.textContent='KONUŞ';launch.setAttribute('aria-label','Yakındaki karakterle konuş (B)');launch.setAttribute('aria-keyshortcuts','B');
  const panel=document.createElement('section');
  panel.id='npc-talk-panel';panel.hidden=true;panel.setAttribute('aria-label','Karakterle konuş');
  panel.innerHTML='<header><strong>Karakterle konuş</strong><button class="npct-close" type="button">Kapat</button></header><p class="npct-note">Düğmeye bir kez dokun, sonra konuş. Cümlen bitince mikrofon kapanır. Tarayıcın sesi tanımak için kendi hizmetine gönderebilir. Hazır sözler için yapay zekâ gerekmez. Kendi yapay zekân açıksa metin Ayarlar’da onayladığın sağlayıcıya gider.</p><label class="npct-room-opt" hidden><input type="checkbox"> Oda NPC sohbetine izin ver. Metin oda sahibi üzerinden NVIDIA’ya gider; mikrofon sesin gönderilmez. Kişisel bilgi yazma.</label><button class="npct-mic" type="button" aria-pressed="false">Mikrofonu aç</button><div class="npct-options"><button type="button" data-intent="greet">Selam</button><button type="button" data-intent="thanks">Teşekkür et</button><button type="button" data-intent="pleasant">Kolay gelsin</button><button type="button" data-intent="rude">Acele et</button></div><form><input type="text" maxlength="120" aria-label="Karaktere ne söylemek istersin?" placeholder="Veya yaz…" autocomplete="off"><button type="submit">Söyle</button></form><p class="npct-status" role="status"></p>';
  document.body.append(launch,panel);
  const label=panel.querySelector('strong'),mic=panel.querySelector('.npct-mic'),status=panel.querySelector('.npct-status'),input=panel.querySelector('form input');
  const roomOpt=panel.querySelector('.npct-room-opt'),roomConsent=roomOpt.querySelector('input');
  roomConsent.onchange=()=>onRoomConsent(roomConsent.checked);
  let chosen=null,recognition=null,generation=0,limit=null,stopping=false,dialogue=null,draft='',submitted=false;
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(typeof Speech!=='function'){mic.disabled=true;mic.textContent='Ses tanıma desteklenmiyor';}
  function micStatus(active){
    mic.setAttribute('aria-pressed',String(active));
    if(typeof Speech!=='function')return;
    mic.disabled=stopping;
    mic.textContent=stopping?'İşleniyor…':active?'Mikrofonu durdur':'Mikrofonu aç';
  }
  function abort(){
    generation++;clearTimeout(limit);limit=null;
    const current=recognition;recognition=null;stopping=false;micStatus(false);
    try{current?.abort();}catch{}
  }
  function noTranscript(){
    if(draft){input.value=draft;status.textContent='Tarayıcı cümleyi kesinleştiremedi. Yazıyı kontrol edip Söyle’ye bas.';}
    else status.textContent='Bir söz algılanmadı. Yeniden dene veya yaz.';
  }
  function stop(){
    if(!recognition||stopping)return;
    clearTimeout(limit);stopping=true;micStatus(false);
    status.textContent='İşleniyor…';
    limit=setTimeout(()=>{
      noTranscript();abort();
    },4000);
    try{recognition.stop();}catch{abort();status.textContent='Ses algılanmadı. İstersen yazarak konuş.';}
  }
  function submit(intent){
    if(!npcTalkIntent(intent)){status.textContent='Anlayamadı. “Selam”, “teşekkürler”, “kolay gelsin” veya “acele et” demeyi dene.';return;}
    if(!chosen||!send(chosen.key,intent)){
      status.textContent='Karaktere yaklaş ve tekrar dene.';return;
    }
    close();
  }
  function utter(phrase){
    if(!chosen||typeof phrase!=='string'||!phrase.trim())return submit(null);
    dialogue?.abort();
    const request=new AbortController();
    dialogue=request;
    if(onPhrase(chosen,phrase,request.signal,value=>{
      if(!request.signal.aborted&&!panel.hidden)status.textContent=value;
    })){
      status.textContent='Yanıt bekleniyor…';
      return;
    }
    dialogue=null;
    submit(classifyNpcPhrase(phrase));
  }
  function listen(){
    if(panel.hidden||!chosen||typeof Speech!=='function'||recognition)return;
    if(!canListen()){status.textContent='Önce oda mikrofonunu kapat. İstersen yazarak konuş.';return;}
    dialogue?.abort();dialogue=null;onListening();
    const session=++generation;
    let current;try{current=new Speech();}catch{status.textContent='Mikrofon açılamadı. İstersen yazarak konuş.';return;}
    recognition=current;draft='';submitted=false;current.lang='tr-TR';current.interimResults=true;
    current.continuous=false;current.maxAlternatives=1;
    current.onresult=event=>{
      if(session!==generation||panel.hidden||submitted)return;
      const result=event.results?.[event.resultIndex||0],text=result?.[0]?.transcript?.trim();
      if(!text)return;
      draft=text.slice(0,120);
      if(result.isFinal===false)return;
      submitted=true;utter(draft);
    };
    current.onspeechstart=()=>{
      if(session!==generation||stopping)return;
      clearTimeout(limit);limit=setTimeout(stop,12000);
    };
    current.onspeechend=()=>{
      if(session!==generation||stopping||submitted)return;
      // A non-continuous session normally finalizes itself; do not interrupt
      // the browser while it is returning its final transcript.
      clearTimeout(limit);limit=setTimeout(stop,2200);
    };
    current.onerror=event=>{
      if(session!==generation||panel.hidden)return;
      if(draft&&!submitted){noTranscript();return;}
      const messages={
        'not-allowed':'Mikrofon izni verilmedi. İstersen yaz.',
        'audio-capture':'Tarayıcı mikrofon sesini alamadı. İstersen yaz.',
        'network':'Tarayıcının ses tanıma hizmetine ulaşılamadı. İstersen yaz.'
      };
      if(!submitted)status.textContent=Object.hasOwn(messages,event.error)?messages[event.error]:'Ses algılanmadı. İstersen yaz.';
    };
    current.onend=()=>{
      if(session!==generation)return;
      recognition=null;stopping=false;clearTimeout(limit);limit=null;micStatus(false);
      if(!submitted&&!panel.hidden&&['Dinliyor…','İşleniyor…'].includes(status.textContent))noTranscript();
    };
    try{
      micStatus(true);status.textContent='Dinliyor…';limit=setTimeout(stop,12000);current.start();
    }catch{abort();status.textContent='Mikrofon açılamadı. İstersen yazarak konuş.';}
  }
  function open(){
    if(!panel.hidden)return false;
    chosen=chooseTarget();
    if(!chosen)return false;
    label.textContent=chosen.label+' ile konuş';input.value='';status.textContent='';
    panel.hidden=false;launch.hidden=true;onOpen();return true;
  }
  function close(relock=true){
    abort();dialogue?.abort();dialogue=null;if(panel.hidden)return;
    panel.hidden=true;chosen=null;input.blur();if(relock)onClose();
  }
  launch.onclick=open;panel.querySelector('.npct-close').onclick=()=>close();
  // Native click covers both tapping and keyboard activation. Releasing the
  // pointer must not stop the utterance that is about to be spoken.
  mic.addEventListener('click',()=>{if(recognition)stop();else listen();});
  for(const button of panel.querySelectorAll('[data-intent]'))button.onclick=()=>submit(button.dataset.intent);
  panel.querySelector('form').onsubmit=e=>{e.preventDefault();const phrase=input.value;input.value='';utter(phrase);};
  panel.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){e.preventDefault();close();}});
  panel.addEventListener('keyup',e=>e.stopPropagation());
  window.addEventListener('blur',abort);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)close(false);});
  window.addEventListener('pagehide',()=>close(false));
  return {isOpen:()=>!panel.hidden,open,close,
    updateRoomShare(available,allowed){roomOpt.hidden=!available;roomConsent.checked=allowed;},
    availability(value){launch.toggleAttribute('data-near',!!value);launch.hidden=!value||!panel.hidden;}};
}
