/* Keep the current document pinned to its release so other tabs/updates cannot mix code. */
(()=>{
 const build=document.querySelector('meta[name="son-cikis-build"]')?.content;
 if(!/^[a-f0-9]{40}$/.test(build||'')||!('serviceWorker' in navigator)||!('caches' in window))return;
 try{const u=new URL(location.href);if(u.searchParams.get('v')!==build){u.searchParams.set('v',build);history.replaceState(history.state,'',u.href);}}catch{}
 let registration,port,busy=false,complete=false,hasPack=false,last=null;
 const pref='son-cikis.offline-pack.v1';
 try{hasPack=localStorage.getItem(pref)==='yes';}catch{}
 const note=()=>document.getElementById('offline-status'),button=()=>document.getElementById('offline-download');
 const mb=n=>(n/1000000).toFixed(1).replace('.',',')+' MB';
 function show(text){if(note())note().textContent=text;}
 function update(s){
  last=s;
  if(s.type==='error'){busy=false;show(s.message);if(button())button().disabled=false;return;}
  const completeNow=s.count===s.length&&s.length>0;complete=completeNow;
  if(button()){button().disabled=busy||complete;button().textContent=complete?'Cihaza indirildi':busy?'İndiriliyor…':'Oyunu cihaza indir';}
  show(complete?'Oyun dosyaları cihazda ('+mb(s.total)+'). Tek oyunculu mod internet olmadan açılabilir.':
   (busy?'İndiriliyor: ':'Cihazda: ')+mb(s.bytes)+' / '+mb(s.total)+' · Kalan '+mb(Math.max(0,s.total-s.bytes))+(busy?'':' · İlk kurulum için Wi-Fi önerilir.'));
  if(s.type==='done'){busy=false;if(button())button().disabled=complete;if(complete){try{localStorage.setItem(pref,'yes');}catch{}hasPack=true;}else show('Bazı dosyalar indirilemedi. Kalan '+mb(Math.max(0,s.total-s.bytes))+' için tekrar dene.');}
  if(s.type==='busy'){busy=false;if(button())button().disabled=false;show('İndirme başka bir sekmede devam ediyor.');}
 }
 async function request(type){
  if(!registration)return;
  const worker=navigator.serviceWorker.controller||registration.active;
  if(!worker){show('Önbellek hazırlanıyor.');return;}
  if(type==='download'){
   busy=true;if(button())button().disabled=true;
   try{await navigator.storage?.persist?.();}catch{}
  }
  port?.close();const channel=new MessageChannel();port=channel.port1;
  port.onmessage=({data:s})=>{
   update(s);
   // Previously opted-in full installations refresh only changed files on new releases.
   if(type==='status'&&s.type==='stats'&&hasPack&&!complete&&!busy&&navigator.onLine&&navigator.connection?.saveData!==true)void request('download');
  };
  worker.postMessage({type,build},[channel.port2]);
 }
 async function init(){
  const btn=button();if(!btn)return;document.getElementById('offline-install').hidden=false;
  btn.addEventListener('click',()=>{if(!busy&&!complete)void request('download');});
  try{
   registration=await navigator.serviceWorker.getRegistration('./')||await navigator.serviceWorker.register('./offline-sw.js');
   registration=await navigator.serviceWorker.ready;
   await request('status');
  }catch{show('Tarayıcı çevrimdışı kurulumu desteklemiyor.');btn.disabled=true;}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else void init();
})();
