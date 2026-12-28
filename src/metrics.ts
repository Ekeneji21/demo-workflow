import { now as clockNow } from './clock';
import { ASSETS, D, H, SLA, WorkOrder, assetById, repairCost } from './data';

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

// ---------- Service levels ----------

export type SlaState = 'ok' | 'risk' | 'breach' | 'met' | 'missed' | 'none';

/** The SLA clock that matters now: response until work starts, then restore until release. */
export function sla(o: WorkOrder, now = clockNow()) {
  const t = SLA[String(o.data[1]?.priority)];
  if (!t || o.status === 'rejected') return { state: 'none' as SlaState, label: '', left: 0 };
  const start = o.ts[0];
  if (o.ts[6]) {
    const ok = (o.ts[6] - start) / H <= t.restore;
    return { state: (ok ? 'met' : 'missed') as SlaState, label: ok ? 'SLA met' : 'SLA missed', left: 0 };
  }
  const respond = !o.ts[3];
  const target = respond ? t.respond : t.restore;
  const used = (now - start) / H;
  const left = target - used;
  const state: SlaState = left < 0 ? 'breach' : used / target > 0.75 ? 'risk' : 'ok';
  const what = respond ? 'response' : 'restore';
  const label = left < 0 ? `${what} overdue ${fmtShort(-left)}` : `${what} ${fmtShort(left)} left`;
  return { state, label, left };
}

const fmtShort = (h: number) => {
  const m = Math.max(1, Math.round(h * 60));
  return m < 60 ? `${m}m` : m < 48 * 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${Math.round(m / 1440)}d`;
};

/** Share of closed orders, requested in the window, that were restored within target. */
export function slaCompliance(orders: WorkOrder[], from: number, to: number) {
  const xs = orders.filter((o) => o.ts[6] && o.ts[0] >= from && o.ts[0] < to && o.data[1]?.priority);
  if (!xs.length) return NaN;
  return xs.filter((o) => sla(o).state === 'met').length / xs.length;
}

// ---------- Period comparisons and monthly series ----------

/** Downtime hours, job count, MTTR and cost for orders requested in [from, to). */
export function period(orders: WorkOrder[], from: number, to: number) {
  const xs = orders.filter((o) => o.status !== 'rejected' && o.ts[0] >= from && o.ts[0] < to);
  const closed = xs.filter((o) => o.ts[6]);
  const down = xs.reduce((s, o) => s + downtimeHours(o, Math.min(to, clockNow())), 0);
  return {
    jobs: xs.length,
    down,
    mttr: closed.length ? closed.reduce((s, o) => s + downtimeHours(o), 0) / closed.length : NaN,
    cost: xs.reduce((s, o) => s + repairCost(o.data[4]), 0),
    availability: 1 - down / (((to - from) / H) * ASSETS.length),
    sla: slaCompliance(orders, from, to),
  };
}

export function months(orders: WorkOrder[], n = 6, now = clockNow()) {
  const d = new Date(now);
  return Array.from({ length: n }, (_, i) => {
    const start = new Date(d.getFullYear(), d.getMonth() - (n - 1 - i), 1).getTime();
    const end = new Date(d.getFullYear(), d.getMonth() - (n - 2 - i), 1).getTime();
    return { label: new Date(start).toLocaleDateString(undefined, { month: 'short' }), ...period(orders, start, Math.min(end, now)) };
  });
}

export function causes(orders: WorkOrder[], from: number) {
  const m = new Map<string, number>();
  for (const o of orders) if (o.ts[0] >= from && o.data[4]?.cause) m.set(String(o.data[4].cause), (m.get(String(o.data[4].cause)) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
