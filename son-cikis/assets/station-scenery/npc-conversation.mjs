const LOCAL='http://127.0.0.1:8736';
const normalize=s=>s.normalize('NFC').toLocaleLowerCase('tr').normalize('NFD')
  .replace(/\p{M}/gu,'').replace(/ı/g,'i').replace(/[^a-z0-9.]+/g,' ').trim();
const clean=s=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,280):'';
const NUM={sekiz:8,dokuz:9,on:10,'on bir':11,'on iki':12,'on uc':13,'on dort':14,'on bes':15,'on alti':16};
const yes=/^(?:evet(?: lutfen)?|tamam(?: yap)?|dogru|onayliyorum|aynen|olur)\.?$/;
const no=/^(?:hayir|vazgec(?:tim)?|iptal(?: et)?)\.?$/;
const READY='Mikrofonla ya da yazarak konuş. Metin bu bilgisayardaki Ollama modeline gider.';
const NOTICES={
  invalid_key:'Bağlantı kodunu kontrol et.',
  provider_key:'NVIDIA API anahtarı geçersiz veya süresi dolmuş.',
  provider_denied:'NVIDIA bu anahtara veya modele erişim vermedi.',
  provider_retired:'Bu model NVIDIA’da artık sunulmuyor. Yardımcıyı güncel bir modelle aç.',
  provider_model:'NVIDIA modeli bulunamadı. Yardımcıyı başka bir model kimliğiyle aç.',
  provider_quota:'NVIDIA kullanım hakkı kalmamış olabilir.',
  provider_rate:'NVIDIA istek sınırına ulaşıldı. Biraz bekleyip tekrar dene.',
  provider_consent:'Ayarlar’dan NVIDIA bağlantısına izin ver.',
  provider_empty:'Model seslendirilecek bir yanıt vermedi. Tekrar dene veya model seçimini değiştir.',
  provider_unavailable:'NVIDIA’ya ulaşılamadı. Bağlantını kontrol et.',
  local_model_unavailable:'Ollama yanıt vermedi. Yardımcıyı ve Ollama’yı kontrol et.',
  busy:'Yardımcı şu an meşgul. Biraz bekleyip tekrar dene.'
};

export function npcSpokenTask(role,raw){
  const phrase=normalize(clean(raw));
  // Limit actions to explicit opt-in requests. Model prose never drives a game event.
  if(/\b(?:yapma|doldurma|verme|girme|cikma|bakma|dokunma|etme)\b/.test(phrase))return null;
  if(role==='Pompacı'&&/\b(?:yakiti|yakit|benzin|litre|litrelik|pompaya|pompada|musteriye)\b/.test(phrase)
     &&/\b(?:doldur\w*|bak\w*|ilgilen\w*|yakiti ver\w*)\b/.test(phrase)){
    const m=phrase.match(/\b(\d+(?:\.\d+)?|on(?: bir| iki| uc| dort| bes| alti)?|sekiz|dokuz)\s+litre(?:\b|lik)/);
    const litres=m?(NUM[m[1]]??Number(m[1])):null;
    const other=/\b(?:kirmizi|benim|bizim|sahsi)\b/.test(phrase);
    const unknownAmount=!m&&/\blitre\b/.test(phrase);
    return {kind:'fuel',litres,other,unknownAmount};
  }
  if(role==='Kasiyer'&&/\b(?:molaya cik|mola ver|izne cik)(?:ar misin|abilir misin)?\b/.test(phrase))return {kind:'break'};
  return null;
}
export function npcLocalBridge({key,fetchImpl=globalThis.fetch}){
  let provider='ollama',nvidiaConsent=false;
  async function send(path,payload,signal){
    const pending=AbortSignal.timeout(path==='chat'?53000:path==='status'?6000:95000);
    const response=await fetchImpl(LOCAL+'/'+path,{method:'POST',credentials:'omit',mode:'cors',cache:'no-store',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(payload),
      signal:signal?AbortSignal.any([signal,pending]):pending});
    if(!response.ok){
      const failure=await response.json().catch(()=>null);
      throw Error((Object.hasOwn(NOTICES,failure?.error)?NOTICES[failure.error]:null)??(response.status===403?NOTICES.invalid_key:'NPC yardımcısı yanıt vermedi.'));
    }
    return response;
  }
  return {
    get provider(){return provider;},
    async ready(){
      const data=await (await send('status',{})).json();
      provider=data?.provider==='nvidia'?'nvidia':'ollama';
      nvidiaConsent=false;
      return data;
    },
    allowNvidia(){if(provider==='nvidia')nvidiaConsent=true;},
    async reply(role,history,signal){
      if(provider==='nvidia'&&!nvidiaConsent)throw Error(NOTICES.provider_consent);
      return (await send('chat',{role,history,protocol:2,nvidiaConsent},signal)).json();
    },
    async voice(text,role,voice,signal){
      const r=await send('voice',{text:text.slice(0,180),role,voice},signal);
      if(!r.headers.get('Content-Type')?.startsWith('audio/wav'))throw Error('Geçersiz ses');
      return r.arrayBuffer();
    }
  };
}
export function createNpcConversations({reply,offer,apply,now=()=>Date.now()}){
  const people=new Map();
  function get(key){
    let state=people.get(key);
    if(!state){
      state={turns:[],pending:null};people.set(key,state);
      if(people.size>20)people.delete(people.keys().next().value);
    }
    return state;
  }
  function add(state,role,text){state.turns.push({role,text});state.turns=state.turns.slice(-8);}
  return {
    reset(){people.clear();},
    async turn(person,value,signal){
      const text=clean(value);
      if(!text||signal?.aborted)return null;
      const state=get(person.key), norm=normalize(text), pending=state.pending;
      if(pending&&pending.until<=now())state.pending=null;
      let output=null;
      add(state,'user',text);
      if(pending&&yes.test(norm)){
        state.pending=null;
        output=pending.until<=now()?'İstek zaman aşımına uğradı. Ne yapmamı istediğini tekrar söyle.':apply(person,pending.task);
      }else if(pending&&no.test(norm)){
        state.pending=null;output='Peki, yapmıyorum.';
      }else{
        const request=npcSpokenTask(person.label,text);
        if(request){
          state.pending=null;
          const idea=offer(person,request);
          if(idea?.task)state.pending={task:idea.task,until:now()+35000};
          output=idea?.reply||'Şu anda bu işi yapamam.';
        }
      }
      let matchedVoice=null;
      if(!output){
        const data=await reply(person.label,state.turns.slice(),signal);
        output=data?.reply;
        matchedVoice=data?.matchedVoice===true;
      }
      if(signal?.aborted)return null;
      output=clean(output).slice(0,180);
      if(!output)throw Error('Karakter boş yanıt verdi.');
      add(state,'assistant',output);
      return {text:output,matchedVoice};
    }
  };
}
export function mountNpcLocalSetting(root,onChange,onManual=()=>{}){
  const row=document.createElement('details');
  row.className='settings-detail';
  row.innerHTML='<summary>NPC yapay zekâsı</summary><p>Yardımcıdan aldığın bağlantı kodunu gir. API anahtarını buraya yazma. Mikrofon için tarayıcı kendi ses tanıma hizmetini kullanabilir.</p><label>Yardımcı bağlantı kodu <input type="password" autocomplete="off" maxlength="64"></label><button type="button" data-npc-connect>Bağla</button><button type="button" data-npc-cloud hidden>NVIDIA’ya izin ver</button><button type="button" data-npc-close disabled>Bağlantıyı kes</button><label><input type="checkbox" disabled> Pompacılar yeni müşteriler için talimat beklesin</label><p role="status"></p>';
  root.append(row);
  const code=row.querySelector('input[type=password]'),manual=row.querySelector('input[type=checkbox]');
  const connect=row.querySelector('[data-npc-connect]'),allow=row.querySelector('[data-npc-cloud]');
  const disconnect=row.querySelector('[data-npc-close]'),status=row.querySelector('[role=status]');
  let pending=null;
  manual.onchange=()=>onManual(manual.checked);
  function reset(){
    onChange(null);onManual(false);manual.checked=false;manual.disabled=true;
    disconnect.disabled=true;allow.hidden=true;pending=null;
  }
  function enable(bridge,notice){
    onChange(bridge);code.value='';status.textContent=notice;
    manual.disabled=false;disconnect.disabled=false;allow.hidden=true;pending=null;
  }
  connect.onclick=async()=>{
    const key=code.value.trim();
    if(!/^[\w-]{22,64}$/.test(key)){status.textContent='Yardımcıda görünen kodu gir.';return;}
    reset();
    const bridge=npcLocalBridge({key});
    connect.disabled=true;status.textContent='Yardımcı doğrulanıyor…';
    try{
      if((await bridge.ready())?.ready!==true)throw Error('Yardımcı hazır değil.');
      if(bridge.provider==='nvidia'){
        pending=bridge;allow.hidden=false;disconnect.disabled=false;
        status.textContent='NVIDIA modu: NPC sohbetindeki metin ve son birkaç mesaj NVIDIA’ya gönderilir. Mikrofon kaydı bu yardımcıdan gönderilmez. Kişisel bilgi yazma.';
      }else enable(bridge,READY);
    }catch(error){
      reset();
      status.textContent=error?.message===NOTICES.invalid_key?error.message:'Yardımcıya ulaşılamadı.';
    }finally{connect.disabled=false;}
  };
  allow.onclick=()=>{
    if(!pending)return;
    pending.allowNvidia();
    enable(pending,'NVIDIA bağlı. Yanıtları NVIDIA üretir; varsa Windows’un Türkçe sesi okur. Yoksa altyazı görünür.');
  };
  disconnect.onclick=()=>{reset();status.textContent='Bağlantı kapalı.';};
}
