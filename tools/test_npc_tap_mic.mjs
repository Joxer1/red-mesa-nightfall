import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountNpcTalk} from '../son-cikis/assets/station-scenery/npc-interact.mjs';

class Node extends EventTarget{
  constructor(){super();this.attrs=new Map();this.children=[];this.nodes=new Map();this.hidden=false;this.disabled=false;}
  append(...children){this.children.push(...children);}
  setAttribute(k,v){this.attrs.set(k,v);}
  querySelector(key){if(!this.nodes.has(key))this.nodes.set(key,new Node());return this.nodes.get(key);}
  querySelectorAll(){return [];}
  blur(){}
  emit(type){this.dispatchEvent(new Event(type));}
}
test('single mic tap waits after release, allows the browser to finalize after speech end, and sends only a recognized intent',t=>{
  const doc=new Node();doc.createElement=()=>new Node();doc.body=new Node();doc.head=new Node();
  const win=new EventTarget(), sessions=[], sent=[];
  globalThis.window=win;globalThis.document=doc;
  t.after(()=>{delete globalThis.window;delete globalThis.document;});
  win.SpeechRecognition=class{
    constructor(){sessions.push(this);this.starts=0;this.stops=0;this.aborts=0;}
    start(){this.starts++;}
    stop(){this.stops++;}
    abort(){this.aborts++;}
  };
  let roomMic=false;
  const talk=mountNpcTalk({chooseTarget:()=>({key:'cashier',label:'Kasiyer'}),canListen:()=>!roomMic,send:(...args)=>{sent.push(args);return true;}});
  const panel=doc.body.children[1],mic=panel.querySelector('.npct-mic');
  assert.equal(talk.open(),true);
  mic.emit('pointerdown');mic.emit('pointerup');
  assert.equal(sessions.length,0);
  mic.emit('click');mic.emit('pointerup');
  const first=sessions[0];
  assert.equal(first.starts,1);assert.equal(first.stops,0);
  assert.equal(mic.attrs.get('aria-pressed'),'true');
  assert.equal(first.continuous,false);
  first.onspeechend();
  assert.equal(first.stops,0);
  assert.equal(mic.attrs.get('aria-pressed'),'true');
  first.onresult({results:[[{transcript:'tesekkurler'}]]});
  assert.deepEqual(sent,[['cashier','thanks']]);
  assert.equal(talk.isOpen(),false);
  assert.equal(talk.open(),true);
  mic.emit('click');
  const second=sessions[1];
  const interim=Object.assign([{transcript:"Bugün işler nasıl?"}],{isFinal:false});
  second.onresult({results:[interim]});
  mic.emit('click');
  assert.equal(second.stops,1);
  second.onend();
  assert.equal(mic.disabled,false);
  assert.equal(panel.querySelector("form input").value,"Bugün işler nasıl?");
  mic.emit('click');
  const third=sessions[2];
  win.dispatchEvent(new Event('blur'));
  third.onresult({results:[[{transcript:'selam'}]]});
  assert.equal(third.aborts,1);
  assert.equal(sent.length,1);
  roomMic=true;
  mic.emit('click');
  assert.equal(sessions.length,3);
});
