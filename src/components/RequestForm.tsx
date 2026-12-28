import { useEffect, useState } from 'react';
import { ASSETS, FAULT_TYPES, assetById } from '../data';
import type { Dispatch } from '../store';

const blank = (assetId: string, operator = '') => {
  const a = assetById(assetId);
  return { assetId, operator, location: `${a.area}, ${a.maker}`, faultType: FAULT_TYPES[0], fault: '' };
};

export function RequestForm({ scanned, operator = '', dispatch, onDone }: { scanned: string | null; operator?: string; dispatch: Dispatch; onDone: () => void }) {
  const [v, setV] = useState(() => blank(scanned || ASSETS[0].id, operator));
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (scanned) setV((x) => ({ ...blank(scanned), operator: x.operator }));
  }, [scanned]);

  const set = (k: keyof typeof v, val: string) =>
    setV((x) => (k === 'assetId' ? { ...blank(val), operator: x.operator, fault: x.fault, faultType: x.faultType } : { ...x, [k]: val }));

  const gaps = [!v.operator.trim() && 'operator name', !v.location.trim() && 'location', !v.fault.trim() && 'fault description'].filter(Boolean);
  const a = assetById(v.assetId);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (gaps.length) return;
    dispatch({
      type: 'create',
      assetId: v.assetId,
      values: { operator: v.operator.trim(), location: v.location.trim(), faultType: v.faultType, fault: v.fault.trim(), scanned: scanned === v.assetId },
    });
    setV(blank(v.assetId));
    setTried(false);
    onDone();
  };

  return (
    <section className="request">
      <div className="req-intro">
        <h2>Report a fault</h2>
        <p>Operators scan the QR tag on the machine, or choose it here. The request goes straight to the supervisor for review.</p>
        <div className="scan-card">
          <span className="muted">{scanned === v.assetId ? 'Scanned asset' : 'Selected asset'}</span>
          <strong>{a.name}</strong>
          <span>{a.id} · {a.area} · {a.maker}</span>
        </div>
      </div>
      <form className="form req-form" onSubmit={submit} noValidate>
        <div className="grid">
          <div className="field">
            <label className="lab" htmlFor="rq-asset">Asset</label>
            <select id="rq-asset" value={v.assetId} onChange={(e) => set('assetId', e.target.value)}>
              {ASSETS.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.id})</option>)}
            </select>
          </div>
          <div className={`field half${tried && !v.operator.trim() ? ' bad' : ''}`}>
            <label className="lab" htmlFor="rq-operator">Operator</label>
            <input id="rq-operator" autoComplete="name" value={v.operator} onChange={(e) => set('operator', e.target.value)} placeholder="Your name" />
          </div>
          <div className={`field half${tried && !v.location.trim() ? ' bad' : ''}`}>
            <label className="lab" htmlFor="rq-location">Location</label>
            <input id="rq-location" value={v.location} onChange={(e) => set('location', e.target.value)} />
          </div>
          <div className="field">
            <label className="lab" htmlFor="rq-type">Fault type</label>
            <select id="rq-type" value={v.faultType} onChange={(e) => set('faultType', e.target.value)}>
              {FAULT_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className={`field${tried && !v.fault.trim() ? ' bad' : ''}`}>
            <label className="lab" htmlFor="rq-fault">What is wrong?</label>
            <textarea id="rq-fault" rows={4} value={v.fault} onChange={(e) => set('fault', e.target.value)} placeholder="For example: fill weights drifting low on head 2 since start of shift" />
          </div>
        </div>
        {tried && gaps.length > 0 && <p className="err">Please add the {gaps.join(', ')}.</p>}
        <div className="actions">
          <button type="submit" className="primary">Submit request</button>
        </div>
      </form>
    </section>
  );
}
