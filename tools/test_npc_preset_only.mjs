import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountNpcTalk} from '../son-cikis/assets/station-scenery/npc-interact.mjs';
class Node extends EventTarget{
  constructor(){super();this.children=[];this.nodes=new Map();this.hidden=false;this.dataset={};}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  contains(){return false;}
  setAttribute(){}
  querySelector(key){if(!this.nodes.has(key))this.nodes.set(key,new Node());return this.nodes.get(key);}
  querySelectorAll(){return [];}
  blur(){}
}
test('NPC role buttons work without a question field or microphone',t=>{
  const doc=new Node();doc.createElement=()=>new Node();doc.body=new Node();doc.head=new Node();
  const w=new EventTarget();
  Object.defineProperty(w,'SpeechRecognition',{get(){throw Error('NPC may not access speech recognition');}});
  globalThis.document=doc;globalThis.window=w;
  t.after(()=>{delete globalThis.window;delete globalThis.document;});
  const sent=[],talk=mountNpcTalk({chooseTarget:()=>({key:'cashier',label:'Kasiyer'}),send:(...args)=>{sent.push(args);return true;}});
  assert.equal(talk.open(),true);
  const panel=doc.body.children[1],options=panel.querySelector('.npct-options').children;
  assert.doesNotMatch(panel.innerHTML,/<(?:form|input|textarea)\b|npct-mic|mikrofon|NVIDIA|Ollama/i);
  assert.deepEqual(options.map(button=>button.dataset.intent),['cashier-shift','thanks-checkout','cashier-praise']);
  options[0].onclick();
  assert.deepEqual(sent,[['cashier','cashier-shift']]);
  assert.equal(talk.isOpen(),false);
});
test('main game and NPC interactions contain no AI transport; ordinary room voice and NPC audio stay',()=>{
  const read=file=>readFileSync(new URL('../son-cikis/'+file,import.meta.url),'utf8');
  const game=read('index.html');
  const npc=read('assets/station-scenery/npc-interact.mjs');
  const room=read('assets/station-scenery/room-chat.mjs');
  const dialogue=read('assets/station-scenery/npc-dialogue.mjs');
  assert.doesNotMatch(game+npc,/mountNpcLocalSetting|localNpcBridge|npc-conversation\.mjs|127\.0\.0\.1:8736|SpeechRecognition/);
  assert.match(game,/mountRoomChat\(/);
  assert.match(game,/sendSharedAction\('npc-talk',data\)/);
  assert.match(room,/getUserMedia\(/);
  assert.match(dialogue,/bank\+'\.mp3/);
});
