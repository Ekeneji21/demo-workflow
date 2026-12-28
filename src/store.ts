import { useEffect, useReducer } from 'react';
import { STAGES, StageData, WorkOrder, seed } from './data';

const KEY = 'maintenance-workflow-demo-v1';

type State = { orders: WorkOrder[]; nextId: number };

type Action =
  | { type: 'create'; assetId: string; values: StageData }
  | { type: 'draft'; id: string; stage: number; field: string; value: StageData[string] }
  | { type: 'complete'; id: string; stage: number; values: StageData }
  | { type: 'reject'; id: string; values: StageData }
  | { type: 'failTest'; id: string; values: StageData }
  | { type: 'reset' };

declare global {
  interface Window {
    claude?: { hot?: { snapshot?: (fn: () => unknown) => void; data?: unknown } };
  }
}

function fresh(): State {
  const orders = seed();
  const max = Math.max(...orders.map((o) => Number(o.id.slice(3))));
  return { orders, nextId: max + 1 };
}

function load(): State {
  const hot = window.claude?.hot?.data as State | undefined;
  if (hot && Array.isArray(hot.orders)) return hot;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (Array.isArray(s.orders)) return s;
    }
  } catch {
    /* storage unavailable: start from sample data */
  }
  return fresh();
}

const patch = (s: State, id: string, fn: (o: WorkOrder) => WorkOrder): State => ({
  ...s,
  orders: s.orders.map((o) => (o.id === id ? fn(o) : o)),
});

function reducer(s: State, a: Action): State {
  const now = Date.now();
  switch (a.type) {
    case 'create': {
      const id = `WO-${s.nextId}`;
      const wo: WorkOrder = {
        id,
        assetId: a.assetId,
        stage: 0,
        status: 'open',
        ts: { 0: now },
        data: { 0: a.values },
        draft: {},
        log: [{ ts: now, text: `${STAGES[0].title} — ${STAGES[0].role}` }],
      };
      return { orders: [...s.orders, wo], nextId: s.nextId + 1 };
    }
    case 'draft':
      return patch(s, a.id, (o) => ({
        ...o,
        draft: { ...o.draft, [a.stage]: { ...(o.draft[a.stage] || {}), [a.field]: a.value } },
      }));
    case 'complete':
      return patch(s, a.id, (o) => {
        const draft = { ...o.draft };
        delete draft[a.stage];
        return {
          ...o,
          stage: a.stage,
          status: a.stage === 7 ? 'closed' : 'open',
          ts: { ...o.ts, [a.stage]: now },
          data: { ...o.data, [a.stage]: a.values },
          draft,
          log: [...o.log, { ts: now, text: `${STAGES[a.stage].title} — ${STAGES[a.stage].role}` }],
        };
      });
    case 'reject':
      return patch(s, a.id, (o) => ({
        ...o,
        status: 'rejected',
        data: { ...o.data, 1: a.values },
        ts: { ...o.ts, 1: now },
        draft: {},
        log: [...o.log, { ts: now, text: 'Request rejected by supervisor' }],
      }));
    case 'failTest':
      // A failed functional test sends the order back to repair (stage 4 must be redone).
      return patch(s, a.id, (o) => {
        const data = { ...o.data };
        const ts = { ...o.ts };
        delete data[4];
        delete ts[4];
        return {
          ...o,
          stage: 3,
          data,
          ts,
          draft: { 4: { ...(o.data[4] || {}) } },
          log: [...o.log, { ts: now, text: `Functional test failed: ${String(a.values.note || 'returned to repair')}` }],
        };
      });
    case 'reset':
      return fresh();
  }
}

export function useStore() {
  const [state, dispatch] = useReducer(reducer, undefined, load);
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
