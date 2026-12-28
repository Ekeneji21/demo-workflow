import { useState } from 'react';
import { now as clockNow } from '../clock';
import {
  CAUSES, IMPACTS, LABOUR_RATE, PRIORITIES, Part, RISKS, STAGES, StageData, TECHNICIANS, TEST_CHECKS, WorkOrder,
  SPARES, assetById, fmtHours, money, partsCost, spareByName, toLocalInput,
} from '../data';
import type { Dispatch } from '../store';
import { assetStats, downtimeHours } from '../metrics';

type Field =
  | { f: string; l: string; type: 'select'; o: string[]; half?: boolean }
  | { f: string; l: string; type: 'text' | 'textarea' | 'number' | 'datetime'; half?: boolean; optional?: boolean; ph?: string }
  | { f: string; l: string; type: 'check' }
  | { f: string; l: string; type: 'parts' }
  | { f: string; l: string; type: 'file'; optional?: boolean };

const FIELDS: Record<number, Field[]> = {
  1: [
    { f: 'priority', l: 'Priority', type: 'select', o: PRIORITIES, half: true },
    { f: 'risk', l: 'Risk', type: 'select', o: RISKS, half: true },
    { f: 'impact', l: 'Production impact', type: 'select', o: IMPACTS },
    { f: 'notes', l: 'Review notes', type: 'textarea', optional: true, ph: 'Context for the planner' },
  ],
  2: [
    { f: 'tech', l: 'Assigned technician', type: 'select', o: TECHNICIANS },
    { f: 'when', l: 'Scheduled start', type: 'datetime', half: true },
    { f: 'est', l: 'Estimated hours', type: 'number', half: true },
    { f: 'resources', l: 'Resources and spares', type: 'textarea', ph: 'Tools, spares, permits, contractors' },
  ],
  3: [
    { f: 'ppe', l: 'PPE checked and worn', type: 'check' },
    { f: 'permit', l: 'Permit to work issued', type: 'check' },
    { f: 'loto', l: 'Energy isolated, lock-out tag-out applied', type: 'check' },
    { f: 'lock', l: 'Isolation lock number', type: 'text', half: true, ph: 'L-123' },
    { f: 'diagnosis', l: 'Diagnosis', type: 'textarea', ph: 'What did you find?' },
  ],
  4: [
    { f: 'hours', l: 'Labour hours', type: 'number', half: true },
    { f: 'cause', l: 'Root cause', type: 'select', o: CAUSES, half: true },
    { f: 'parts', l: 'Parts used', type: 'parts' },
    { f: 'action', l: 'Work carried out', type: 'textarea', ph: 'Describe the repair' },
  ],
  5: [
    ...TEST_CHECKS.map((c) => ({ f: c, l: c, type: 'check' as const })),
    { f: 'result', l: 'Verification result', type: 'select', o: ['Pass', 'Fail'] },
    { f: 'evidence', l: 'Evidence photo', type: 'file', optional: true },
    { f: 'note', l: 'Test notes', type: 'textarea', ph: 'Readings, samples, observations' },
  ],
  6: [
    { f: 'prod', l: 'Production acceptance by', type: 'text', half: true },
    { f: 'qa', l: 'Quality approval by', type: 'text', half: true },
    { f: 'fit', l: 'Production accepts equipment back into service', type: 'check' },
    { f: 'gmp', l: 'QA confirms equipment is fit for GMP use', type: 'check' },
  ],
  7: [{ f: 'note', l: 'Closure note', type: 'textarea', ph: 'Lessons learned, follow-up actions' }],
};

const DEFAULTS: Record<number, StageData> = {
  1: { priority: 'P2 High', risk: 'Medium', impact: 'Reduced output' },
  2: { tech: TECHNICIANS[0], est: 2, resources: 'Standard tool kit' },
  4: { cause: CAUSES[0], parts: [] },
  5: { result: 'Pass' },
  6: { prod: 'K. Sibanda', qa: 'P. Chirwa' },
};

function missing(stage: number, v: StageData) {
  return (FIELDS[stage] || [])
    .filter((fd) => !('optional' in fd && fd.optional) && fd.type !== 'parts')
    .filter((fd) => (fd.type === 'check' ? v[fd.f] !== true : v[fd.f] === undefined || String(v[fd.f]).trim() === ''))
    .map((fd) => fd.l);
}

function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 480 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export function StageForm({ wo, orders, dispatch, signer, stock }: { wo: WorkOrder; orders: WorkOrder[]; dispatch: Dispatch; signer: string; stock: Record<string, number> }) {
  const n = wo.stage + 1;
  const stage = STAGES[n];
  const v: StageData = { ...(DEFAULTS[n] || {}), ...(n === 2 && !wo.draft[2]?.when ? { when: toLocalInput(clockNow() + 3600e3) } : {}), ...(wo.draft[n] || {}) };
  const [tried, setTried] = useState(false);
  const set = (field: string, value: StageData[string]) => dispatch({ type: 'draft', id: wo.id, stage: n, field, value });
  const gaps = missing(n, v);
  const parts = (v.parts as Part[]) || [];

  const submit = () => {
    setTried(true);
    if (gaps.length) return;
    if (n === 5 && v.result === 'Fail') return dispatch({ type: 'failTest', id: wo.id, values: v });
    dispatch({ type: 'complete', id: wo.id, stage: n, values: v, by: signer });
    setTried(false);
  };

  const label = n === 1 ? 'Approve and send to planning' : n === 5 && v.result === 'Fail' ? 'Record failure and return to repair' : n === 7 ? 'Sign and close work order' : n >= 5 ? `Sign and complete step ${n + 1}` : `Complete step ${n + 1}`;

  return (
    <div className="form">
      <div className="form-head">
        <span>Next step · {stage.role}</span>
        <h3>{stage.title}</h3>
      </div>

      {n === 7 && <CloseSummary wo={wo} orders={orders} />}

      <div className="grid">
        {(FIELDS[n] || []).map((fd) => {
          const id = `f-${wo.id}-${n}-${fd.f.replace(/\W+/g, '-')}`;
          const bad = tried && gaps.includes(fd.l);
          const cls = `field${'half' in fd && fd.half ? ' half' : ''}${bad ? ' bad' : ''}`;
          if (fd.type === 'check')
            return (
              <label key={fd.f} className={`check${bad ? ' bad' : ''}`} htmlFor={id}>
                <input id={id} type="checkbox" checked={v[fd.f] === true} onChange={(e) => set(fd.f, e.target.checked)} />
                <span>{fd.l}</span>
              </label>
            );
          if (fd.type === 'parts')
            return (
              <div key={fd.f} className="field">
                <span className="lab">{fd.l}</span>
                <div className="parts">
                  {parts.map((p, i) => (
                    <div className="part" key={i}>
                      <input aria-label="Part name" placeholder="Part from store" list={`spares-${wo.assetId}`} value={p.name} onChange={(e) => {
                        const sp = spareByName(e.target.value);
                        set('parts', parts.map((x, j) => (j === i ? { ...x, name: e.target.value, cost: sp ? sp.cost : x.cost } : x)));
                      }} />
                      <input aria-label="Quantity" type="number" min={0} value={p.qty} onChange={(e) => set('parts', parts.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} />
                      <input aria-label="Unit cost" type="number" min={0} value={p.cost} onChange={(e) => set('parts', parts.map((x, j) => (j === i ? { ...x, cost: Number(e.target.value) } : x)))} />
                      <button type="button" className="ghost sm" onClick={() => set('parts', parts.filter((_, j) => j !== i))}>Remove</button>
                    </div>
                  ))}
                  <datalist id={`spares-${wo.assetId}`}>
                    {SPARES.filter((x) => x.assets.includes(wo.assetId)).map((x) => <option key={x.no} value={x.name}>{x.no} · {stock[x.no] ?? 0} in stock</option>)}
                  </datalist>
                  {parts.map((p, i) => {
                    const sp = spareByName(p.name);
                    return sp ? <span key={i} className="muted">{sp.no} · bin {sp.bin} · {stock[sp.no] ?? 0} in stock{(stock[sp.no] ?? 0) < p.qty ? ' · not enough stock' : ''}</span> : null;
                  })}
                  <button type="button" className="ghost sm" onClick={() => set('parts', [...parts, { name: '', qty: 1, cost: 0 }])}>Add part</button>
                </div>
                <div className="cost">
                  <span>Labour {fmtHours(Number(v.hours) || 0)} × {money(LABOUR_RATE)}/h = {money((Number(v.hours) || 0) * LABOUR_RATE)}</span>
                  <span>Parts {money(partsCost(parts))}</span>
                  <strong>Total {money((Number(v.hours) || 0) * LABOUR_RATE + partsCost(parts))}</strong>
                </div>
              </div>
            );
          if (fd.type === 'file')
            return (
              <div key={fd.f} className="field">
                <label className="lab" htmlFor={id}>{fd.l}</label>
                <input id={id} type="file" accept="image/*" onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) set(fd.f, await shrink(f).catch(() => undefined));
                }} />
                {typeof v[fd.f] === 'string' && <img className="evidence" src={String(v[fd.f])} alt="Test evidence" />}
              </div>
            );
          return (
            <div key={fd.f} className={cls}>
              <label className="lab" htmlFor={id}>{fd.l}</label>
              {fd.type === 'select' ? (
                <select id={id} value={String(v[fd.f] ?? '')} onChange={(e) => set(fd.f, e.target.value)}>
                  {fd.o.map((o) => <option key={o}>{o}</option>)}
                </select>
              ) : fd.type === 'textarea' ? (
                <textarea id={id} rows={3} placeholder={fd.ph} value={String(v[fd.f] ?? '')} onChange={(e) => set(fd.f, e.target.value)} />
              ) : (
                <input id={id} placeholder={fd.ph} type={fd.type === 'datetime' ? 'datetime-local' : fd.type} step={fd.type === 'number' ? 0.5 : undefined} min={fd.type === 'number' ? 0 : undefined}
                  value={String(v[fd.f] ?? '')} onChange={(e) => set(fd.f, fd.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />
              )}
            </div>
          );
        })}
      </div>

      {tried && gaps.length > 0 && <p className="err">Still needed: {gaps.join(', ')}.</p>}

      <div className="actions">
        <button type="button" className="primary" onClick={submit}>{label}</button>
        <span className="muted sign">Signed as {signer}</span>
        {n === 1 && (
          <button type="button" className="ghost" onClick={() => dispatch({ type: 'reject', id: wo.id, values: v })}>Reject request</button>
        )}
      </div>
    </div>
  );
}

function CloseSummary({ wo, orders }: { wo: WorkOrder; orders: WorkOrder[] }) {
  const after = orders.map((o) => (o.id === wo.id ? { ...o, status: 'closed' as const } : o));
  const s = assetStats(wo.assetId, after);
  const a = assetById(wo.assetId);
  return (
    <div className="close-sum">
      <div><span>Downtime</span><strong>{fmtHours(downtimeHours(wo))}</strong></div>
      <div><span>{a.name} MTBF, 90 days</span><strong>{fmtHours(s.mtbf)}</strong></div>
      <div><span>MTTR, 90 days</span><strong>{fmtHours(s.mttr)}</strong></div>
      <div><span>Availability</span><strong>{(s.availability * 100).toFixed(1)}%</strong></div>
    </div>
  );
}
