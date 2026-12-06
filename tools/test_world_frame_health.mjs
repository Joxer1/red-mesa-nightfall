import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorldFrameHealth,safeIdleWarmup} from '../son-cikis/world-frame-health.mjs';
import {createArrivalWarmup} from '../son-cikis/vehicle-arrival.mjs';

test('optional post-movement errors used to skip the only canvas render: render the advanced state once',()=>{
  let clock=0,moved=0,drawn=0;
  const f=createWorldFrameHealth({now:()=>clock});
  for(let i=0;i<10;i++){
    clock+=16;
    f.begin(clock,true,true);
    f.run(()=>{
      f.mark('movement-and-simulation');
      moved++;
      f.mark('late-cosmetics');
      throw Error('Bad optional pose');
    },()=>{drawn++;f.present();});
  }
  assert.equal(moved,10);
  assert.equal(drawn,10);
  assert.equal(f.snapshot().filter(x=>x.kind==='frame-error').length,1,'do not amplify repeated failures');
  assert.equal(f.snapshot().find(x=>x.kind==='frame-error')?.phase,'late-cosmetics');
  assert.ok(f.snapshot().some(x=>x.kind==='fallback-render'));
});
test('lost WebGL can recover without touching simulation, and render errors are not retried in-frame',()=>{
  const events=[];
  const f=createWorldFrameHealth({onLoadState:value=>events.push(value)});
  let prevented=0,drawn=0,ticks=0;
  const draw=()=>{drawn++;f.present();};
  f.onLost({preventDefault(){prevented++;}});
  f.begin(0,true,true);
  f.run(()=>{ticks++;throw Error('lost during effects');},draw);
  assert.equal(drawn,0);
  f.onRestored();
  f.begin(16,true,true);
  f.run(()=>{ticks++;f.mark('render');throw Error('driver not ready yet');},draw);
  assert.equal(drawn,0);
  f.begin(32,true,true);
  f.run(()=>{ticks++;draw();},draw);
  assert.equal(ticks,3);assert.equal(drawn,1);
  assert.equal(prevented,1);assert.deepEqual(events,[true,false]);
  assert.ok(f.snapshot().some(x=>x.kind==='context-restored'));
});
test('only observable frame gaps are logged; prolonged updates and slow render are distinguished',()=>{
  let t=0;
  const f=createWorldFrameHealth({now:()=>t,verbose:true});
  f.begin(10,true);
  f.run(()=>{t=10;f.mark('render');t=90;f.present();},()=>{});
  assert.equal(f.drawCost,80);
  assert.deepEqual(f.snapshot().find(x=>x.kind==='slow-frame'),{kind:'slow-frame',ms:90,phase:'render',phaseMs:80});
  f.begin(10_000,false);
  f.begin(20_000,true);
  assert.equal(f.snapshot().filter(x=>x.kind==='raf-gap').length,0);
  f.begin(20_200,true);
  f.longFrame({duration:220,renderStart:0,other:'not persisted'});
  assert.deepEqual(f.snapshot().slice(-2),[{kind:'raf-gap',ms:200},{kind:'browser-long-frame',ms:220,renderStarted:false}]);
});
test('warm ups wait for real idle headroom without losing urgent work',()=>{
 const timeout={didTimeout:true,timeRemaining:()=>0},real={didTimeout:false,timeRemaining:()=>14};
 assert.equal(safeIdleWarmup({playing:true,deadline:timeout}),false);
 assert.equal(safeIdleWarmup({playing:true,deadline:real,drawCost:15}),true);
 assert.equal(safeIdleWarmup({playing:true,deadline:{didTimeout:false,timeRemaining:()=>4},drawCost:20}),false);
 assert.equal(safeIdleWarmup({playing:false,deadline:timeout}),true);
 assert.equal(safeIdleWarmup({playing:false,lost:true,deadline:real}),false);
 const callbacks=[],operations=[];
 const geometry={isBufferGeometry:true},material={map:{isTexture:true}};
 const mesh={isMesh:true,geometry,material,traverse:visit=>visit(mesh)};
 const warm=createArrivalWarmup({renderer:{compile:()=>operations.push('compile'),initTexture:()=>operations.push('texture')},
   scene:{},camera:{},schedule:cb=>callbacks.push(cb),canRun:d=>safeIdleWarmup({playing:true,deadline:d}),primeDraw:()=>operations.push('geometry')});
 warm(mesh,{urgent:true});
 callbacks.shift()(timeout);
 assert.deepEqual(operations,[]);
 for(let i=0;callbacks.length&&i<12;i++)callbacks.shift()(real);
 assert.deepEqual(operations,['geometry','texture','compile']);
});
