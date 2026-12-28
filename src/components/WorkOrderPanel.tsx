import { useEffect, useRef } from 'react';
import { Part, STAGES, StageData, WorkOrder, assetById, fmtDate, fmtHours, money, repairCost } from '../data';
import type { Dispatch } from '../store';
import { downtimeHours, sla } from '../metrics';
import { StageForm } from './StageForm';

function summary(i: number, d: StageData | undefined): string {
  if (!d) return '';
  switch (i) {
    case 0: return `${d.operator} · ${d.location} · ${d.faultType}. ${d.fault}${d.scanned ? ' · Logged by QR scan' : ''}`;
    case 1: return `${d.priority} · ${d.risk} risk · ${d.impact}${d.notes ? `. ${d.notes}` : ''}`;
    case 2: return `${d.tech} · ${d.when ? fmtDate(new Date(String(d.when)).getTime()) : ''}${d.est ? ` · est. ${d.est} h` : ''} · ${d.resources}`;
    case 3: return `PPE, permit and isolation confirmed · Lock ${d.lock}. ${d.diagnosis}`;
    case 4: {
      const parts = (d.parts as Part[]) || [];
      const p = parts.length ? parts.map((x) => `${x.qty}× ${x.name}`).join(', ') : 'No parts';
      return `${d.hours} h labour · ${p} · Root cause: ${d.cause} · Cost ${money(repairCost(d))}. ${d.action}`;
    }
    case 5: return `${d.result} · ${d.note}`;
    case 6: return `Accepted by ${d.prod} (Production) · Approved by ${d.qa} (QA)`;
    case 7: return String(d.note || 'Closed');
  }
  return '';
}

export function WorkOrderPanel({ wo, orders, dispatch, onClose, touring, signer, stock }: { wo: WorkOrder; orders: WorkOrder[]; dispatch: Dispatch; onClose: () => void; touring?: boolean; signer: string; stock: Record<string, number> }) {
  const a = assetById(wo.assetId);
  const ref = useRef<HTMLDivElement>(null);
  const open = wo.status === 'open' && wo.stage < 7;

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    ref.current?.focus();
    return () => removeEventListener('keydown', k);
  }, [onClose]);

  useEffect(() => {
    ref.current?.querySelector('.step.now')?.scrollIntoView({ block: 'nearest' });
  }, [wo.stage]);

  const status = wo.status === 'rejected' ? 'Rejected' : wo.status === 'closed' ? 'Closed' : 'Open';

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="panel" role="dialog" aria-modal="true" aria-label={`${wo.id} ${a.name}`} tabIndex={-1} ref={ref}>
        <header className="panel-head">
          <div>
            <span className="muted">{wo.id} · {a.id}</span>
            <h2>{a.name}</h2>
            <p>{String(wo.data[0]?.fault)}</p>
          </div>
          <button type="button" className="ghost" onClick={onClose} aria-label="Close panel">Close</button>
        </header>

        <div className="facts">
          <div><span>Status</span><strong className={`st-${status.toLowerCase()}`}>{status}</strong></div>
          <div><span>Priority</span><strong>{String(wo.data[1]?.priority ?? 'Awaiting review')}</strong></div>
          <div><span>{wo.ts[6] ? 'Downtime' : 'Elapsed'}</span><strong>{fmtHours(downtimeHours(wo))}</strong></div>
          <div><span>Service level</span><strong className={`sla-tx s-${sla(wo).state}`}>{sla(wo).label || '—'}</strong></div>
        </div>

        {touring && (
          <div className="tour" role="status">
            <strong>Walkthrough</strong> Each role completes its step in turn: {STAGES[Math.min(wo.stage + 1, 7)].role} is working on step {Math.min(wo.stage + 2, 8)} of 8.
          </div>
        )}
        <ol className="steps">
          {STAGES.map((s, i) => {
            const done = wo.data[i] !== undefined && i <= wo.stage;
            const now = open && i === wo.stage + 1;
            const rejected = wo.status === 'rejected' && i === 1;
            return (
              <li key={i} className={`step tone-${s.tone}${done ? ' done' : ''}${now ? ' now' : ''}${rejected ? ' rej' : ''}`}>
                <div className="dot">{done && !rejected ? '✓' : i + 1}</div>
                <div className="step-body">
                  <div className="step-title">
                    <strong>{s.title}</strong>
                    {wo.ts[i] && <span className="muted">{fmtDate(wo.ts[i])}</span>}
                  </div>
                  {rejected ? <p className="sum">Rejected. {String(wo.data[1]?.notes || '')}</p> : done ? <><p className="sum">{summary(i, wo.data[i])}</p>{wo.data[i]?.signedBy && i > 0 ? <p className="signed">Signed by {String(wo.data[i]?.signedBy)}</p> : null}</> : <p className="sub">{s.sub}</p>}
                  {done && i === 5 && typeof wo.data[5]?.evidence === 'string' && <img className="evidence" src={String(wo.data[5].evidence)} alt="Test evidence" />}
                  {now && !touring && <StageForm key={`${wo.id}-${i}`} wo={wo} orders={orders} dispatch={dispatch} signer={signer} stock={stock} />}
                  {now && touring && <p className="working">{s.role} is completing this step…</p>}
                </div>
              </li>
            );
          })}
        </ol>

        <section className="log">
          <h4>Audit trail</h4>
          <ul>
            {[...wo.log].reverse().map((l, i) => (
              <li key={i}><span className="muted">{fmtDate(l.ts)}</span> {l.text}</li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}
