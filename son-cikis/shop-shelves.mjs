export const SHOP_SHELF_BUY = 115;
export const SHOP_SHELF_SELL = 80;
export const SHOP_SHELF_REACH = 1.7;

// Store only stable authored slot IDs and an uninstalled-shelf count. The
// host owns transitions; guests mirror this state before receiving products.
export function normalizeShelfLayout(snapshot, slotIds) {
  const known = new Set(slotIds);
  const installed = Array.isArray(snapshot?.installed)
    ? [...new Set(snapshot.installed.filter(id => known.has(id)))].sort()
    : [];
  const available = Math.min(known.size - installed.length,
    Math.max(0, Math.floor(Number(snapshot?.available) || 0)));
  return { installed, available };
}

export function shelfLayoutAction(previous, { action, id, cash, slotIds, inReach, occupied, inUse }) {
  const layout = normalizeShelfLayout(previous, slotIds);
  const reject = code => ({ code, layout, cash });
  const total = layout.installed.length + layout.available;
  if (action === 'buy') {
    if (total >= new Set(slotIds).size) return reject('limit');
    if (!Number.isFinite(cash) || cash < SHOP_SHELF_BUY) return reject('funds');
    layout.available++;
    cash -= SHOP_SHELF_BUY;
  } else if (action === 'sell') {
    if (!layout.available) return reject('no-shelf');
    layout.available--;
    cash += SHOP_SHELF_SELL;
  } else if (action === 'install' || action === 'remove') {
    if (!slotIds.includes(id) || !inReach) return reject('distance');
    const index = layout.installed.indexOf(id);
    if (action === 'install') {
      if (index >= 0) return reject('already-installed');
      if (!layout.available) return reject('no-shelf');
      if (occupied) return reject('blocked');
      layout.installed.push(id);
      layout.installed.sort();
      layout.available--;
    } else {
      if (index < 0) return reject('empty-slot');
      if (inUse) return reject('in-use');
      layout.installed.splice(index, 1);
      layout.available++;
    }
  } else return reject('invalid');
  return { code: action, layout, cash };
}
