import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BASE_NPC_CLIP_BANK as NPC_CLIP_BANK} from '../son-cikis/assets/station-scenery/voices/clip-bank.mjs';
import {selectNpcClip,npcDialogueVolume,npcVoiceEnabled,setNpcVoiceEnabled} from '../son-cikis/assets/station-scenery/npc-dialogue.mjs';
import {classifyNpcPhrase} from '../son-cikis/assets/station-scenery/npc-interact.mjs';
const source=new URL('../son-cikis/assets/station-scenery/voices/',import.meta.url);
test('each Turkish NPC role gets local synthetic female and male clips with repeat-safe variations',()=>{
  const banks=new Set();
  let count=0;
  for(const key of Object.keys(NPC_CLIP_BANK)){
    const {f,m}=NPC_CLIP_BANK[key];
    assert.ok(f&&m);
    for(const samples of [Object.values(f),Object.values(m)]){
      assert.ok(samples.length>=2);
      for(const clip of samples){
        assert.match(clip.bank,/^(staff|driver|shopper)-(f|m)$/);
        assert.ok(clip.at>=0 && clip.duration>.40 && clip.duration<6);
        assert.ok(clip.text.length>5);
        banks.add(clip.bank);count++;
      }
    }
    if(key!=='fuel_request'){
      const stable=selectNpcClip({key,voice:'f'},'event-1');
      assert.equal(stable,selectNpcClip({key,voice:'f'},'event-1'));
      const alternatives=new Set(Array.from({length:20},(_,i)=>selectNpcClip({key,voice:'f'},'event-'+i)));
      assert.ok(alternatives.size>=2);
    }
  }
  assert.equal(count,94);
  let bytes=0;
  for(const bank of banks){
    const blob=readFileSync(new URL(bank+'.mp3',source));bytes+=blob.length;
    assert.ok(blob.subarray(0,3).toString()==='ID3'||blob[0]===255);
  }
  assert.ok(bytes<1.1*1024*1024);
});
test('pump voice says the exact authorized liters, rejects hostile keys, and interactive aliases resolve',()=>{
  for(const voice of ['f','m']){
    const clips=Array.from({length:9},(_,i)=>selectNpcClip({key:'fuel_request',voice,litres:i+8}));
    assert.equal(new Set(clips.map(c=>c.text)).size,9);
    assert.match(clips[0].text,/sekiz litre/);
    assert.match(clips.at(-1).text,/on altı litre/);
    for(const key of ['npc_greet','npc_pleasant','npc_thanks','npc_rude'])assert.ok(selectNpcClip({key,voice}));
  }
  assert.equal(selectNpcClip({key:'fuel_request',voice:'f',litres:34}),null);
  assert.equal(selectNpcClip({key:'__proto__',voice:'f'}),null);
  assert.equal(selectNpcClip({key:'cashier_greet',voice:'m.wav'}),null);
});
test('near NPC sound falls off to zero and audio preference can be changed',()=>{
  assert.ok(npcDialogueVolume(2)>npcDialogueVolume(8));
  assert.equal(npcDialogueVolume(13),0);
  assert.equal(npcDialogueVolume(NaN),0);
  assert.equal(setNpcVoiceEnabled(false),false);
  assert.equal(npcVoiceEnabled(),false);
  assert.equal(setNpcVoiceEnabled(true),true);
});

test('NPC phrases accept Turkish and ASCII keyboard spelling without matching substrings',()=>{
  const cases=[
    ['Teşekkürler','tesekkurler','thanks'],
    ['Sağ ol','sag ol','thanks'],
    ['Nasılsın','nasilsin','greet'],
    ['Çabuk ol','cabuk ol','rude'],
    ['Çok güzel','cok guzel','pleasant'],
    ['Günaydın','gunaydin','greet'],
    ['İyi çalışmalar','iyi calismalar','pleasant'],
    ['Selamün aleyküm','selamun aleykum','greet']
  ];
  for(const [turkish,ascii,intent] of cases){
    for(const input of [turkish,turkish.normalize('NFD'),turkish.toLocaleUpperCase('tr'),ascii,ascii.toUpperCase()]){
      assert.equal(classifyNpcPhrase('  '+input+'!  '),intent,input);
    }
  }
  for(const input of ['güle güle','Xnasilsin','cabuk olduk',null])assert.equal(classifyNpcPhrase(input),null);
  assert.equal(classifyNpcPhrase('selam, cabuk ol'),'rude');
});
