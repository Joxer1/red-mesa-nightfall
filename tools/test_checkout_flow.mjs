import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const html=readFileSync(process.env.CHECKOUT_FLOW_HTML||new URL('../son-cikis/index.html',import.meta.url),'utf8');
const fn=name=>{
  const result=html.match(new RegExp('^function '+name+'\\([^]*?^}', 'm'));
  assert.ok(result,name);return result[0];
};
function game({playerX=.2,guest=false,npc=false,actor='host',lock=null}={}){
  const customer={state:'waiting',order:{id:'cart-1',scanItems:['first','second']},shopping:{placed:2,picks:[1,2]}};
  const sent=[],scanned=[];
  const context={
    storeCashierStatus:npc?'working':'none',customerPanicking:c=>c?.panic,customerStunned:c=>c?.stun,
    shopperAtCounter:c=>!c?.far, checkoutPosition:{x:0,z:0},
    shiftState:{registerPoint:{x:0,z:0},customer},playerBody:{position:{x:playerX,z:0}},
    online:{peer:{id:actor},monitorLocks:{cashier:lock}},
    isOnlineGuest:()=>guest, sendOnlineState:()=>sent.push('pose'),
    sendSharedAction:(...args)=>{sent.push(args);return true;},performance:{now:()=>42},
    startCustomerCheckout:c=>{c.state='checkout';context.shiftState.order=c.order;return true;},
    scanCheckoutProduct:item=>scanned.push(item)
  };
  const f=runInNewContext(['manualCheckoutReady','canStartManualCheckout','requestManualCheckout'].map(fn).join('\n')+'\nrequestManualCheckout',context);
  return {f,customer,context,sent,scanned};
}
test('direct first scan starts sale and scans that product exactly once; E starts only',()=>{
  const a=game(),b=game();
  assert.equal(a.f(1),true);assert.equal(a.customer.state,'checkout');
  assert.equal(a.f(1),false);assert.deepEqual(a.scanned,['second']);
  assert.equal(b.f(),true);assert.equal(b.customer.state,'checkout');assert.deepEqual(b.scanned,[]);
});
test('no claim from afar, with unpaid/unfinished basket, panic, occupied cashier or NPC',()=>{
  for(const a of [game({playerX:20}),game({npc:true}),game({lock:'guest'})]){
    assert.equal(a.f(0),false);assert.equal(a.customer.state,'waiting');assert.deepEqual(a.scanned,[]);
  }
  for(const update of [c=>c.far=true,c=>c.panic=true,c=>c.stun=true,c=>c.shopping.placed=0]){
    const a=game();update(a.customer);assert.equal(a.f(),false);assert.equal(a.customer.state,'waiting');
  }
});
test('guest sends position then item index without speculative sales or modal',()=>{
  const a=game({guest:true,actor:'guest'});
  assert.equal(a.f(0),true);
  assert.equal(a.customer.state,'waiting');assert.deepEqual(a.scanned,[]);
  assert.equal(a.sent[0],'pose');assert.equal(a.sent[1][0],'checkout-start');
  assert.equal(a.sent[1][1].orderId,'cart-1');assert.equal(a.sent[1][1].firstScanIndex,0);
  assert.match(html,/case 'checkout-start':\{[^]*?canStartManualCheckout\(customer,remote.target,peerId\)[^]*?scanCheckoutProduct\(item,peerId,true\)/);
});
test('normal retail world inputs bypass the modal and POS keeps existing payment buttons',()=>{
  assert.doesNotMatch(html,/oddQuestions|isOdd|TUHAF MÜŞTERİ|SİPARİŞİ KABUL ET|ŞİMDİLİK REDDET|customer-decline-order/);
  assert.match(html,/if\(requestManualCheckout\(\)\)return;/);
  assert.match(html,/if\(waiting\)\{requestManualCheckout\(basket.scanItems.indexOf\(selected\)\)/);
  assert.match(html,/if\(allScanned\)\{[^]*?action:'pay'/);
});

test('each checkout starts with zero entered change, scans do not fill it, and NPC automation does not touch it',()=>{
  const actualStart=fn('startCustomerCheckout');
  const actualScan=fn('scanCheckoutProduct');
  const sale=fn('confirmCashPayment');
  assert.doesNotMatch(fn('tickStoreCashier'),/changeGiven\s*=/);
  assert.match(sale,/if\(!byNpc&&shiftState\.changeGiven!==order\.change\)/);
  assert.match(sale,/shiftState\.order=null;\s*shiftState\.changeGiven=0;/);
  const items=[{price:20,mesh:{parent:{},visible:true}},{price:30,mesh:{parent:{},visible:true}}];
  const customer={state:'waiting',order:{id:'cart-new',change:10,scanItems:items}};
  const context={online:{peer:null,monitorLocks:{}},NPC_CASHIER:'@npc',storeCashierStatus:'none',
    shiftState:{customer,changeGiven:20},customerPanicking:()=>false,customerStunned:()=>false,shopperAtCounter:()=>true,
    checkoutOrderGroup:{userData:{shoppingOrderId:'cart-new'}},checkoutBagGroup:null,checkoutTerminal3D:null,
    playGameSound(){},updateShiftHud(){},updateCheckoutTerminal(){},speakCheckoutSmallTalk(){},
    canUseCheckoutScanner:()=>true,putScannedProductIntoBag:()=>true};
  const pair=runInNewContext([actualStart,actualScan,'({startCustomerCheckout,scanCheckoutProduct})'].join('\n'),context);
  context.customerStunned=()=>true;
  assert.equal(pair.startCustomerCheckout(customer),undefined);
  assert.equal(customer.state,'waiting');
  context.customerStunned=()=>false;
  assert.equal(pair.startCustomerCheckout(customer),true);
  assert.equal(context.shiftState.changeGiven,0);
  assert.equal(pair.scanCheckoutProduct(items[0],null,true),true);
  assert.equal(context.shiftState.changeGiven,0);
  assert.equal(pair.scanCheckoutProduct(items[1],null,true),true);
  assert.equal(context.shiftState.changeGiven,0);
  assert.equal(context.shiftState.order.scannedTotal,50);
});
