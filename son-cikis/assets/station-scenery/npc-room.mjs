import {validNpcTalkTarget} from './npc-interact.mjs';

const validId=id=>typeof id==='string'&&/^[a-f0-9]{24}$/.test(id);
const bounded=(text,max)=>typeof text==='string'&&text.length<=max
  ?text.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim():'';

export function createNpcRoomHost({allowed, lookup, bridge, deliver, now=()=>performance.now()}){
  const pending=new Map(), histories=new Map(), last=new Map();
  let used=[], active=0;
  function remove(peer){
    const job=pending.get(peer);
    if(job){pending.delete(peer);job.abort();}
    histories.delete(peer);
    // Keep the cooldown during reconnects; entries expire on the next valid call.
  }
  function reset(){
    for(const [peer] of pending)remove(peer);
    histories.clear();
    // A host toggle does not reset the hourly usage budget.
  }
  async function submit(connection, message){
    if(!allowed(connection)||!validId(message.id)||message.consent!==true||
      !validNpcTalkTarget(message.target))return false;
    const peer=connection.peer, current=bridge(), line=bounded(message.text,120);
    if(!line||current?.provider!=='nvidia')return false;
    const send=(status,text)=>deliver(connection,{type:'room-npc-result',id:message.id,status,...(text?{text}:{})});
    const role=lookup(connection,message.target);
    if(!role){send('far');return false;}
    const time=now();
    for(const [id,mark] of last)if(mark+10000<=time)last.delete(id);
    if(pending.has(peer)||active>=2||last.has(peer)){send('wait');return false;}
    used=used.filter(mark=>mark+3600000>time);
    if(used.length>=60){send('limit');return false;}
    const control=new AbortController();
    pending.set(peer,control);active++;last.set(peer,time);used.push(time);
    let npcs=histories.get(peer);
    if(!npcs){npcs=new Map();histories.set(peer,npcs);}
    const turns=[...(npcs.get(message.target)||[]),{role:'user',text:line}];
    const live=()=>pending.get(peer)===control&&!control.signal.aborted&&allowed(connection)&&bridge()===current;
    try{
      const answer=await current.reply(role,turns,control.signal);
      if(!live())return false;
      if(lookup(connection,message.target)!==role){send('far');return false;}
      const text=bounded(answer?.reply,180);
      if(!text){send('failed');return false;}
      npcs.delete(message.target);
      npcs.set(message.target,[...turns,{role:'assistant',text}].slice(-6));
      if(npcs.size>4)npcs.delete(npcs.keys().next().value);
      send('ok',text);
      return true;
    }catch{
      if(live())send('failed');
      return false;
    }finally{
      active--;
      if(pending.get(peer)===control)pending.delete(peer);
    }
  }
  return {submit,remove,reset};
}

const RESULT=Object.freeze({
  far:'NPC’ye biraz daha yaklaş ve yeniden dene.',
  wait:'Biraz bekleyip yeniden dene. Oda NPC sohbeti meşgul.',
  limit:'Bu odanın saatlik NPC sohbet sınırına ulaşıldı.',
  failed:'Oda sahibinin NVIDIA bağlantısı yanıt veremedi. Hazır sözleri kullanabilirsin.'
});
export function createNpcRoomGuest({send,makeId=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join(''),timeout=55000}){
  let open=false,consent=false,pending=null;
  function settle(value,error){
    if(!pending)return;
    const job=pending;pending=null;
    clearTimeout(job.timer);job.signal.removeEventListener('abort',job.abort);
    error?job.reject(Error(error)):job.resolve(value);
  }
  return {
    available:()=>open,
    permitted:()=>consent,
    allow(value){consent=open&&value===true;if(!consent)settle(null);},
    offer(value){open=value===true;if(!open){consent=false;settle(null,'Oda NPC paylaşımı kapandı.');}},
    async ask(target,text,signal){
      if(!open||!consent||signal.aborted||!validNpcTalkTarget(target)||!bounded(text,120))return null;
      if(pending)settle(null);
      const id=makeId();
      return new Promise((resolve,reject)=>{
        const abort=()=>settle(null);
        const timer=setTimeout(()=>settle(null,'Oda NPC yanıtı gecikti. Tekrar dene.'),timeout);
        pending={id,signal,abort,timer,resolve,reject};
        signal.addEventListener('abort',abort,{once:true});
        if(!send({type:'room-npc-submit',id,target,text:bounded(text,120),consent:true}))
          settle(null,'Oda sahibiyle bağlantı kesildi.');
      });
    },
    receive(message){
      if(!open||!consent||!pending||message.id!==pending.id)return;
      const text=message.status==='ok'?bounded(message.text,180):'';
      if(text)settle({text,matchedVoice:false});
      else settle(null,Object.hasOwn(RESULT,message.status)?RESULT[message.status]:RESULT.failed);
    }
  };
}
