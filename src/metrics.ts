import { now as clockNow } from './clock';
import { ASSETS, D, H, WorkOrder, assetById, repairCost } from './data';

export const WINDOW_DAYS = 90;

/** Hours from request until the equipment was released (or until now if still open). */
export function downtimeHours(o: WorkOrder, now = clockNow()) {
  const end = o.ts[6] ?? (o.status === 'open' ? now : o.ts[1] ?? now);
  return (end - o.ts[0]) / H;
}

/** Share of output lost while a fault is open, by production impact. */
export function lossFactor(o: WorkOrder) {
  const i = o.data[1]?.impact;
  if (o.stage >= 3 && o.stage < 6) return 1; // isolated for repair: no output
  return i === 'Line stopped' ? 1 : i === 'No production impact' ? 0 : 0.35;
}

/** Units of output lost to one work order (sample rates). */
export function unitsLost(o: WorkOrder, now = clockNow()) {
  if (o.status === 'rejected') return 0;
  return Math.round(downtimeHours(o, now) * assetById(o.assetId).rate * lossFactor(o));
}

export type AssetState = 'Running' | 'Fault reported' | 'Down' | 'Released';

export function assetState(assetId: string, orders: WorkOrder[]): AssetState {
  const open = orders.filter((o) => o.assetId === assetId && o.status === 'open');
  if (open.some((o) => o.stage < 6 && (o.stage >= 3 || o.data[1]?.impact === 'Line stopped'))) return 'Down';
  if (open.some((o) => o.stage < 6)) return 'Fault reported';
  if (open.length) return 'Released';
  return 'Running';
}

export function assetStats(assetId: string, orders: WorkOrder[], now = clockNow()) {
  const since = now - WINDOW_DAYS * D;
  const mine = orders.filter((o) => o.assetId === assetId && o.status !== 'rejected' && o.ts[0] >= since);
  const closed = mine.filter((o) => o.status === 'closed');
  const down = mine.reduce((s, o) => s + downtimeHours(o, now), 0);
  const failures = mine.length;
  const mttr = closed.length ? closed.reduce((s, o) => s + downtimeHours(o, now), 0) / closed.length : NaN;
  const mtbf = failures ? (WINDOW_DAYS * 24 - down) / failures : WINDOW_DAYS * 24;
  const availability = 1 - down / (WINDOW_DAYS * 24);
  const cost = mine.reduce((s, o) => s + repairCost(o.data[4]), 0);
  const lost = mine.reduce((s, o) => s + unitsLost(o, now), 0);
  return { failures, down, mttr, mtbf, availability, cost, closed, lost };
}

export function fleetStats(orders: WorkOrder[], now = clockNow()) {
  const open = orders.filter((o) => o.status === 'open' && o.stage < 7);
  const down = ASSETS.filter((a) => assetState(a.id, orders) === 'Down').length;
  const closed = orders.filter((o) => o.status === 'closed' && o.ts[0] >= now - WINDOW_DAYS * D);
  const mttr = closed.length ? closed.reduce((s, o) => s + downtimeHours(o, now), 0) / closed.length : NaN;
  const cost30 = orders
    .filter((o) => o.ts[4] && o.ts[4] >= now - 30 * D)
    .reduce((s, o) => s + repairCost(o.data[4]), 0);
  const per = ASSETS.map((a) => assetStats(a.id, orders, now));
  const availability = per.reduce((s, p) => s + p.availability, 0) / per.length;
  return { open: open.length, down, mttr, cost30, availability, closed: closed.length };
}
