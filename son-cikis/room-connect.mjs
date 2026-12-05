// Retry only the named game room. A WebRTC "open" is not success until the
// game's welcome message arrives, and stale attempts cannot replace a room.
export function createRoomJoin({peer,roomId,sendJoin,onConnection,onData,onStatus,
    maxAttempts=3,connectMs=11500,welcomeMs=5000,retryMs=1250,
    schedule=setTimeout,cancel=clearTimeout}){
  let active=true,joined=false,attempt=0,current=null,alarm=null,retry=null;
  const clear=()=>{cancel(alarm);cancel(retry);alarm=retry=null;};
  function detach(){const old=current;current=null;onConnection(null);try{old?.close();}catch{}}
  function fail(reason){
    if(!active||joined||!current)return;
    clear();detach();
    if(attempt>=maxAttempts){active=false;onStatus(reason);return;}
    onStatus('retry');
    retry=schedule(dial,retryMs);
  }
  function dial(){
    if(!active||joined||current)return;
    attempt++;
    if(peer.destroyed||peer.disconnected){active=false;onStatus('signal');return;}
    let connection;
    try{connection=peer.connect(roomId,{reliable:true});}catch{}
    if(!connection){
      if(attempt>=maxAttempts){active=false;onStatus('signal');return;}
      onStatus('retry');retry=schedule(dial,retryMs);return;
    }
    current=connection;onConnection(connection);
    let sent=false;
    const owns=()=>active&&current===connection;
    const open=()=>{
      if(!owns()||sent||joined)return;
      sent=true;cancel(alarm);
      onStatus('handshake');
      alarm=schedule(()=>fail('blocked'),welcomeMs);
      sendJoin(connection);
    };
    connection.on('open',open);
    connection.on('data',message=>{
      if(!owns()||!message||typeof message!=='object')return;
      if(!joined){
        if(message.type==='welcome'){
          clear();joined=true;
        }else if(message.type==='room-full'){
          clear();joined=true;
        }else return;
      }
      onData(message);
    });
    connection.on('close',()=>{
      if(!owns())return;
      if(!joined)fail('blocked');
      else {active=false;clear();detach();onStatus('closed');}
    });
    connection.on('error',()=>{if(owns()&&!joined)fail('blocked');});
    alarm=schedule(()=>fail('blocked'),connectMs);
    if(connection.open)open();
  }
  return {start:dial,
    peerError(error){if(error?.type==='peer-unavailable')fail('missing');},
    stop({close=true}={}){active=false;clear();if(close&&current)detach();}};
}
export function roomCodeFromInput(value){
  const input=String(value||'').trim();
  if(!input)return '';
  let raw=input;
  try{const u=new URL(input);raw=u.searchParams.get('oda')||'';}catch{}
  const code=raw.toUpperCase().replace(/[\s-]/g,'');
  return /^[A-Z0-9]{6}$/.test(code)?code:'';
}
