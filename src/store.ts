import { useEffect, useReducer } from 'react';
import { PM_LAST, PM_TASKS, Part, SPARES, STAGES, StageData, WorkOrder, assetById, seed, signerFor, spareByName } from './data';
import { clock } from './clock';
import { autoValues, hash01, history, randomRequest, stageMinutes } from './sim';

const KEY = 'maintenance-workflow-demo-v3';

export type SimEvent = { ts: number; text: string; id?: string; kind: 'new' | 'step' | 'fail' | 'close' | 'reject' | 'stock' | 'pm' };

export type State = {
  orders: WorkOrder[];
  nextId: number;
  /** App time in ms. Follows real time, or runs faster while the simulator is on. */
  clock: number;
  sim: { running: boolean; speed: number; breakdowns: boolean };
  events: SimEvent[];
  /** When each preventive task was last completed. */
  pmDone: Record<string, number>;
  /** Spare parts on hand, by part number. */
  stock: Record<string, number>;
  /** Purchase orders on the way, by part number. */
  onOrder: Record<string, { qty: number; eta: number; po: string }>;
  nextPo: number;
};

type Action =
  | { type: 'create'; assetId: string; values: StageData }
  | { type: 'draft'; id: string; stage: number; field: string; value: StageData[string] }
  | { type: 'complete'; id: string; stage: number; values: StageData; by?: string }
  | { type: 'reject'; id: string; values: StageData }
  | { type: 'failTest'; id: string; values: StageData }
  | { type: 'auto'; id: string; fail?: boolean; advance?: boolean }
  | { type: 'tick'; dt: number; skip?: string | null }
  | { type: 'sim'; running?: boolean; speed?: number; breakdowns?: boolean }
  | { type: 'raisePm'; pmId: string; by: string }
  | { type: 'reorder'; no: string; qty: number }
  | { type: 'reset' };

declare global {
  interface Window {
    claude?: { hot?: { snapshot?: (fn: () => unknown) => void; data?: unknown } };
  }
}

/** Simulated minutes per real second for each speed setting. */
export const SPEEDS = [
  { v: 5, label: '5 min/s' },
  { v: 20, label: '20 min/s' },
  { v: 60, label: '1 h/s' },
];

function fresh(): State {
  const t = Date.now();
  const orders = seed(t, history());
  const max = Math.max(...orders.map((o) => Number(o.id.slice(3))));
  return {
    orders, nextId: max + 1, clock: t, sim: { running: false, speed: 20, breakdowns: true }, events: [],
    pmDone: Object.fromEntries(PM_TASKS.map((p) => [p.id, t - PM_LAST[p.id] * 864e5])),
    stock: Object.fromEntries(SPARES.map((p) => [p.no, p.stock])),
    onOrder: { 'SP-2003': { qty: 2, eta: t + 3 * 864e5, po: 'PO-7731' } },
    nextPo: 7732,
  };
}

function upgrade(s: Partial<State> | undefined): State | null {
  if (!s || !Array.isArray(s.orders) || typeof s.nextId !== 'number' || !s.stock || !s.pmDone) return null;
  return {
    pmDone: s.pmDone, stock: s.stock, onOrder: s.onOrder || {}, nextPo: s.nextPo || 7732,
    orders: s.orders,
    nextId: s.nextId,
    clock: Math.max(Number(s.clock) || 0, Date.now()),
    sim: { running: false, speed: s.sim?.speed ?? 20, breakdowns: s.sim?.breakdowns ?? true },
    events: Array.isArray(s.events) ? s.events : [],
  };
}

function load(): State {
  const hot = upgrade(window.claude?.hot?.data as State | undefined);
  if (hot) return hot;
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw && upgrade(JSON.parse(raw));
    if (s) return s;
  } catch {
    /* storage unavailable: start from sample data */
  }
  return fresh();
}

const label = (o: WorkOrder) => `${o.id} ${assetById(o.assetId).name}`;

const ev = (s: State, e: Omit<SimEvent, 'ts'>): SimEvent[] => [{ ts: s.clock, ...e }, ...s.events].slice(0, 60);

const patch = (s: State, id: string, fn: (o: WorkOrder) => WorkOrder): State => ({
  ...s,
  orders: s.orders.map((o) => (o.id === id ? fn(o) : o)),
});

function create(s: State, assetId: string, values: StageData): State {
  const id = `WO-${s.nextId}`;
  const t = s.clock;
  const wo: WorkOrder = {
    id, assetId, stage: 0, status: 'open', ts: { 0: t }, data: { 0: values }, draft: {},
    log: [{ ts: t, text: `${STAGES[0].title} — ${STAGES[0].role}` }],
  };
  const next = { ...s, orders: [...s.orders, wo], nextId: s.nextId + 1 };
  return { ...next, events: ev(s, { kind: 'new', id, text: `${label(wo)}: ${values.fault}` }) };
}

function complete(s: State, id: string, n: number, values: StageData, by?: string): State {
  const t = s.clock;
  const o0 = s.orders.find((o) => o.id === id);
  if (!o0) return s;
  const next = patch(s, id, (o) => {
    const draft = { ...o.draft };
    delete draft[n];
    return {
      ...o,
      stage: n,
      status: n === 7 ? 'closed' : 'open',
      ts: { ...o.ts, [n]: t },
      data: { ...o.data, [n]: { ...values, signedBy: by || signerFor(STAGES[n].role) } },
      draft,
      log: [...o.log, { ts: t, text: `${STAGES[n].title} — signed by ${by || signerFor(STAGES[n].role)}` }],
    };
  });
  const text = n === 7 ? `${label(o0)} closed` : n === 6 ? `${label(o0)} released back to production` : `${label(o0)}: ${STAGES[n].title.toLowerCase()}`;
  let out: State = { ...next, events: ev(s, { kind: n === 7 ? 'close' : 'step', id, text }) };
  // Repair records draw the parts used from the store.
  if (n === 4) {
    const stock = { ...out.stock };
    for (const p of (values.parts as Part[]) || []) {
      const sp = spareByName(p.name);
      if (sp) {
        stock[sp.no] = Math.max(0, (stock[sp.no] ?? 0) - (Number(p.qty) || 0));
        if (stock[sp.no] <= sp.min) out = { ...out, events: ev(out, { kind: 'stock', text: `${sp.name} (${sp.no}) at ${stock[sp.no]}, below minimum ${sp.min}` }) };
      }
    }
    out = { ...out, stock };
  }
  // Closing a preventive work order resets that task's due date.
  const pmId = o0.data[0]?.pmId as string | undefined;
  if (n === 7 && pmId) out = { ...out, pmDone: { ...out.pmDone, [pmId]: t } };
  return out;
}

function failTest(s: State, id: string, values: StageData): State {
  const t = s.clock;
  const o0 = s.orders.find((o) => o.id === id);
  if (!o0) return s;
  // A failed functional test sends the order back to repair: stage 5 must be redone.
  const next = patch(s, id, (o) => {
    const data = { ...o.data };
    const ts = { ...o.ts };
    delete data[4];
    delete ts[4];
    return {
      ...o, stage: 3, data, ts, draft: { 4: { ...(o.data[4] || {}) } },
      log: [...o.log, { ts: t, text: `Functional test failed: ${String(values.note || 'returned to repair')}` }],
    };
  });
  return { ...next, events: ev(s, { kind: 'fail', id, text: `${label(o0)} failed functional testing, back to repair` }) };
}

/** Complete the next stage of a work order with simulated values. */
function auto(s: State, o: WorkOrder, fail?: boolean): State {
  const n = o.stage + 1;
  if (o.status !== 'open' || n > 7) return s;
  const failed = o.log.some((l) => l.text.startsWith('Functional test failed'));
  const doFail = n === 5 && !failed && (fail ?? hash01(`${o.id}:fail`) < 0.18);
  const values = autoValues(o, n, s.clock, doFail);
  return doFail ? failTest(s, o.id, values) : complete(s, o.id, n, values);
}

function tick(s: State, dt: number, skip?: string | null): State {
  let next: State = { ...s, clock: s.clock + dt };
  // Purchase orders arrive once their lead time has passed.
  for (const [no, o] of Object.entries(next.onOrder)) {
    if (next.clock >= o.eta) {
      const sp = SPARES.find((p) => p.no === no)!;
      const onOrder = { ...next.onOrder };
      delete onOrder[no];
      next = { ...next, onOrder, stock: { ...next.stock, [no]: (next.stock[no] ?? 0) + o.qty }, events: ev(next, { kind: 'stock', text: `${o.po} received: ${o.qty} × ${sp.name} into ${sp.bin}` }) };
    }
  }
  if (!s.sim.running) return next;
  // Each role completes its stage once the simulated time for that stage has passed.
  for (const o of s.orders) {
    if (o.status !== 'open' || o.id === skip) continue;
    for (let guard = 0; guard < 8; guard++) {
      const cur = next.orders.find((x) => x.id === o.id)!;
      if (cur.status !== 'open' || cur.stage >= 7) break;
      const last = Math.max(...Object.values(cur.ts));
      if (next.clock - last < stageMinutes(cur, cur.stage + 1) * 60e3) break;
      const before = next.clock;
      next = auto({ ...next, clock: Math.min(before, last + stageMinutes(cur, cur.stage + 1) * 60e3) }, cur);
      next.clock = before;
    }
  }
  // New breakdowns arrive at random, about one every five simulated hours across the plant.
  if (s.sim.breakdowns) {
    const hours = dt / 3600e3;
    if (Math.random() < 1 - Math.exp(-0.2 * hours)) {
      const busy = new Set(next.orders.filter((o) => o.status === 'open' && o.stage < 6).map((o) => o.assetId));
      const req = randomRequest();
      if (!busy.has(req.assetId)) next = create(next, req.assetId, req.values);
    }
  }
  return next;
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'create':
      return create(s, a.assetId, a.values);
    case 'draft':
      return patch(s, a.id, (o) => ({
        ...o,
        draft: { ...o.draft, [a.stage]: { ...(o.draft[a.stage] || {}), [a.field]: a.value } },
      }));
    case 'complete':
      return complete(s, a.id, a.stage, a.values, a.by);
    case 'raisePm': {
      const pm = PM_TASKS.find((p) => p.id === a.pmId);
      if (!pm) return s;
      const as = assetById(pm.assetId);
      const next = create(s, pm.assetId, {
        operator: a.by, location: `${as.area}, ${as.maker}`, faultType: 'Preventive', fault: `${pm.id} ${pm.title}`, pmId: pm.id, scanned: false,
      });
      return { ...next, events: ev(next, { kind: 'pm', id: `WO-${s.nextId}`, text: `Preventive work order raised for ${pm.id}` }) };
    }
    case 'reorder': {
      const sp = SPARES.find((p) => p.no === a.no);
      if (!sp || s.onOrder[a.no]) return s;
      const po = `PO-${s.nextPo}`;
      return {
        ...s, nextPo: s.nextPo + 1,
        onOrder: { ...s.onOrder, [a.no]: { qty: a.qty, eta: s.clock + sp.lead * 864e5, po } },
        events: ev(s, { kind: 'stock', text: `${po} raised for ${a.qty} × ${sp.name}, due in ${sp.lead} days` }),
      };
    }
    case 'reject': {
      const o0 = s.orders.find((o) => o.id === a.id);
      const next = patch(s, a.id, (o) => ({
        ...o, status: 'rejected', data: { ...o.data, 1: a.values }, ts: { ...o.ts, 1: s.clock }, draft: {},
        log: [...o.log, { ts: s.clock, text: 'Request rejected by supervisor' }],
      }));
      return o0 ? { ...next, events: ev(s, { kind: 'reject', id: a.id, text: `${label(o0)} rejected at review` }) } : next;
    }
    case 'failTest':
      return failTest(s, a.id, a.values);
    case 'auto': {
      const o = s.orders.find((x) => x.id === a.id);
      if (!o) return s;
      // The walkthrough moves the clock on by the time the step would take, so durations stay realistic.
      return auto(a.advance ? { ...s, clock: s.clock + stageMinutes(o, o.stage + 1) * 60e3 } : s, o, a.fail);
    }
    case 'tick':
      return tick(s, a.dt, a.skip);
    case 'sim':
      return { ...s, sim: { ...s.sim, ...Object.fromEntries(Object.entries(a).filter(([k, v]) => k !== 'type' && v !== undefined)) } };
    case 'reset':
      return fresh();
  }
}

export function useStore() {
  const [state, dispatch] = useReducer(reducer, undefined, load);
  clock.t = state.clock;
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* ignore quota or privacy errors */
    }
  }, [state]);
  useEffect(() => {
    window.claude?.hot?.snapshot?.(() => state);
  }, [state]);
  return { state, dispatch };
}

export type Dispatch = ReturnType<typeof useStore>['dispatch'];
