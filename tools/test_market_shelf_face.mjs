import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {shelfStockFace,chooseShelfStockSlot,foodShelfContact} from '../son-cikis/market-shelf-face.mjs';
import {marketPlacementValid} from '../son-cikis/market-fixture-placement.mjs';
import {projectShiftInventory} from '../son-cikis/shift-save.mjs';

const surfaces=[.4,.8].map(y=>({y,minX:-1.1,maxX:1.1,minZ:-.44,maxZ:.44}));
test('stock stays on the used face; two food faces share a six-unit capacity',()=>{
  assert.equal(shelfStockFace('food',.8),1);
  assert.equal(shelfStockFace('food',-.8),-1);
  assert.equal(shelfStockFace('drink',-.8),0);
  assert.equal(chooseShelfStockSlot('food',0,-1,new Set()),6);
  assert.equal(chooseShelfStockSlot('food',6,1,new Set()),0);
  assert.equal(chooseShelfStockSlot('drink',6,0,new Set()),-1);
  assert.equal(chooseShelfStockSlot('food',8,-1,new Set([0,1,2,6,7,9])),-1);
  for(let i=0;i<6;i++){
    const front=foodShelfContact(i,surfaces),back=foodShelfContact(i+6,surfaces);
    assert(front.z>.25);assert(back.z<-.25);
    assert.equal(front.y,back.y);
    assert.ok(Math.abs(back.yaw-front.yaw-Math.PI)<.001);
  }
});
test('an open rear food face is valid, but a closed drinks front or stocked face cannot face a wall',()=>{
  const area={minX:-5,maxX:5,minZ:-4,maxZ:4};
  const route={area,links:[{from:{x:-4,z:0},to:{x:4,z:0}}]};
  const opts={size:{halfX:1.2,halfZ:.45},regions:[area],route};
  const p={x:0,z:3.42,turn:0};
  assert.equal(marketPlacementValid(p,{...opts,shelfType:'food'}).ok,true);
  assert.equal(marketPlacementValid(p,{...opts,shelfType:'drink'}).code,'face-blocked');
  assert.equal(marketPlacementValid(p,{...opts,shelfType:'food',requiredFaces:[1,-1]}).code,'face-blocked');
});
test('returning unpaid rear-slot stock keeps the slot and restores stock once',()=>{
  const save=projectShiftInventory({shelves:[{id:'shelf-0',products:[{slot:0,kind:'product-box'}]}],
    stock:1,returns:[{shelfId:'shelf-0',slot:6,kind:'product-bag'}],held:[],crates:[],locate:()=>({position:{x:0,y:0,z:0},yaw:0})});
  assert.equal(save.stock,2);
  assert.deepEqual(save.shelves[0].products.map(p=>p.slot),[0,6]);
});
test('failed browsing routes to the door, never along the checkout path',()=>{
  const src=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  const fn=src.match(/^function abortCustomerShopping\([\s\S]*?^}/m)?.[0];
  assert.ok(fn);
  const aisle={x:-5,z:-14},door={x:-6,z:-11.5},outside={x:-6,z:-9},queue={x:-3.65,z:-17.6},detour={x:-6,z:-12};
  const scopes={settleCustomerShopping:()=>{},clearCheckoutOrderProducts:()=>{},setCharacterAnimation:()=>{},
    thiefWorld:()=>detour,planMarketCustomerWalk:()=>[detour]};
  runInNewContext(fn,scopes);
  const c={instance:{},exitPath:[queue,aisle,door,outside]};
  scopes.abortCustomerShopping(c);
  assert.equal(c.state,'leaving');
  assert.equal(c.path.includes(queue),false);
  assert.equal(c.path.at(-1),outside);
});
