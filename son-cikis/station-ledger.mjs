// The host advances this ledger from active play time only. Guests render the
// same snapshot; a pause, refresh or disconnect is never a billing timer.
export const STATION_DAY_MS=20*60_000;
const LEGACY_DAY_MS=180_000;
export const STATION_BILL_DAYS=30;
export const STATION_ELECTRICITY=600;
const MAX_CASH=1e12, MAX_DAY=1_000_001;
const money=value=>Number.isFinite(value)&&value>0?
  Math.round(Math.min(MAX_CASH,value)*100)/100:0;
const wholeDay=value=>Number.isInteger(value)&&value>0?Math.min(MAX_DAY,value):1;

export function makeStationLedger(raw){
  const day=wholeDay(raw?.day);
  const elapsed=raw?.elapsedMs,previousLength=raw?.cycleMs===STATION_DAY_MS?STATION_DAY_MS:LEGACY_DAY_MS;
  const elapsedMs=Number.isFinite(elapsed)&&elapsed>=0&&elapsed<previousLength?
    (previousLength===STATION_DAY_MS?elapsed:elapsed/previousLength*STATION_DAY_MS):0;
  const invoice=raw?.lastInvoice;
  let lastInvoice=null;
  if(invoice&&Number.isInteger(invoice.day)&&invoice.day>0&&
     invoice.day<day&&invoice.day%STATION_BILL_DAYS===0){
    const electricity=STATION_ELECTRICITY,police=money(invoice.police),arrears=money(invoice.arrears);
    const total=money(electricity+police+arrears);
    const paid=Math.min(total,money(invoice.paid));
    lastInvoice={day:invoice.day,electricity,police,arrears,total,paid,remaining:money(total-paid)};
  }
  return {day,elapsedMs,cycleMs:STATION_DAY_MS,due:money(raw?.due),pendingPolice:money(raw?.pendingPolice),lastInvoice};
}

// Receipts count only the actual debit; insufficient funds remain in one
// place until invoiced, rather than being both a negative wallet and a debt.
export function chargeStationPoliceFine(ledger,cash,amount=150){
  const wallet=money(cash), value=money(amount);
  const paid=Math.min(wallet,value), deferred=money(value-paid);
  ledger.pendingPolice=money(ledger.pendingPolice+deferred);
  return {cash:money(wallet-paid),paid,deferred};
}

export function payStationBill(ledger,cash){
  const wallet=money(cash);
  const paid=Math.min(wallet,ledger.due);
  ledger.due=money(ledger.due-paid);
  return {cash:money(wallet-paid),paid};
}

export function tickStationLedger(ledger,deltaMs,cash){
  const invoices=[];
  if(!Number.isFinite(deltaMs)||deltaMs<=0)return {cash,invoices};
  const passed=ledger.elapsedMs+deltaMs;
  const nextDay=Math.min(MAX_DAY,ledger.day+Math.floor(passed/STATION_DAY_MS));
  const firstInvoice=(Math.floor((ledger.day-1)/STATION_BILL_DAYS)+1)*STATION_BILL_DAYS;
  ledger.day=nextDay;
  ledger.elapsedMs=nextDay===MAX_DAY?0:passed%STATION_DAY_MS;
  for(let day=firstInvoice;day<nextDay;day+=STATION_BILL_DAYS){
    const electricity=STATION_ELECTRICITY, police=ledger.pendingPolice, arrears=ledger.due;
    ledger.pendingPolice=0;
    ledger.due=money(electricity+police+arrears);
    const total=ledger.due, payment=payStationBill(ledger,cash);
    cash=payment.cash;
    const invoice={day,electricity,police,arrears,total,paid:payment.paid,remaining:ledger.due};
    ledger.lastInvoice=invoice;
    invoices.push(invoice);
  }
  return {cash,invoices};
}
