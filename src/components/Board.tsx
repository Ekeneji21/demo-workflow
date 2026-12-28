import { useMemo, useState } from 'react';
import { ASSETS, PRIORITIES, ROLES, STAGES, WorkOrder, assetById, fmtDay, fmtHours, initials, nextRole, waitingOn } from '../data';
import { downtimeHours, sla } from '../metrics';

type Tab = 'open' | 'mine' | 'critical' | 'closed' | 'all';

const prioClass = (p?: unknown) => (typeof p === 'string' ? `p${p[1]}` : 'p0');
const prioLabel = (p?: unknown) => (typeof p === 'string' ? p.slice(3) : 'New');

function Progress({ o }: { o: WorkOrder }) {
  return (
    <div className="prog" aria-label={`Step ${Math.min(o.stage + 1, 8)} of 8 done`}>
      {STAGES.map((_, i) => <i key={i} className={i <= o.stage && o.status !== 'rejected' ? 'on' : ''} />)}
    </div>
  );
}

function who(o: WorkOrder, role: string) {
  if (o.status === 'closed') return { tag: 'OK', text: 'Closed' };
  if (o.status === 'rejected') return { tag: '—', text: 'Rejected' };
  const r = nextRole(o)!;
  if (waitingOn(o, role)) return { tag: initials(ROLES.find((x) => x.id === role)!.name), text: 'Your action' };
  return { tag: initials(r.replace(' and ', ' ')), text: r };
}

export function Board({ orders, role, onOpen }: { orders: WorkOrder[]; role: string; onOpen: (id: string) => void }) {
  const [tab, setTab] = useState<Tab>('open');
  const [q, setQ] = useState('');
  const [prio, setPrio] = useState('');
  const [mode, setMode] = useState<'board' | 'list'>('board');

  const isOpen = (o: WorkOrder) => o.status === 'open' && o.stage < 7;
  const tabs: { id: Tab; label: string; test: (o: WorkOrder) => boolean }[] = [
    { id: 'open', label: 'Open', test: isOpen },
    { id: 'mine', label: 'Waiting on me', test: (o) => waitingOn(o, role) },
    { id: 'critical', label: 'Critical and high', test: (o) => isOpen(o) && /P1|P2/.test(String(o.data[1]?.priority)) },
    { id: 'closed', label: 'Closed', test: (o) => o.status === 'closed' },
    { id: 'all', label: 'All orders', test: () => true },
  ];
  const cur = tabs.find((t) => t.id === tab)!;

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return orders
      .filter(cur.test)
      .filter((o) => !prio || o.data[1]?.priority === prio)
      .filter((o) => {
        if (!t) return true;
        const a = assetById(o.assetId);
        return [o.id, a.name, a.id, a.area, String(o.data[0]?.fault), String(o.data[0]?.operator)].join(' ').toLowerCase().includes(t);
      })
      .sort((a, b) => b.ts[0] - a.ts[0]);
  }, [orders, cur, q, prio]);

  const card = (o: WorkOrder) => {
    const a = assetById(o.assetId);
    const pr = o.data[1]?.priority;
    const w = who(o, role);
    const mine = waitingOn(o, role);
    return (
      <button key={o.id} type="button" className={`wo tone-${STAGES[Math.min(o.stage + 1, 7)].tone}${mine ? ' mine' : ''}`} onClick={() => onOpen(o.id)}>
        <div className="wo-top">
          <span className="muted">{o.id} · {String(o.data[0]?.faultType || 'Breakdown')}</span>
          <span className={`prio ${prioClass(pr)}`}>{prioLabel(pr)}</span>
        </div>
        <strong>{String(o.data[0]?.fault)}</strong>
        <span className="muted">{a.id} · {a.name}</span>
        <Progress o={o} />
        {o.status === 'open' && sla(o).label && <span className={`sla s-${sla(o).state}`}>{sla(o).label}</span>}
        <div className="wo-foot">
          <span className="who"><b>{w.tag}</b>{w.text}</span>
          <span className="muted">{o.status === 'closed' ? fmtDay(o.ts[7]) : fmtHours(downtimeHours(o))}</span>
        </div>
      </button>
    );
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>Work orders</h1>
        <p className="muted">Every job from QR fault report to authorised release and close-out</p>
      </div>
      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            {t.label} <span className="n">{orders.filter(t.test).length}</span>
          </button>
        ))}
      </div>
      <div className="filters">
        <input id="wo-search" type="search" placeholder="Filter by tag, equipment or fault" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter work orders" />
        <select id="wo-prio" value={prio} onChange={(e) => setPrio(e.target.value)} aria-label="Filter by priority">
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
        </select>
        <div className="seg" role="group" aria-label="Layout">
          <button type="button" className={mode === 'board' ? 'on' : ''} onClick={() => setMode('board')}>Board</button>
          <button type="button" className={mode === 'list' ? 'on' : ''} onClick={() => setMode('list')}>List</button>
        </div>
      </div>

      {mode === 'board' ? (
        <div className="board" tabIndex={0} aria-label="Work orders by step">
          {STAGES.map((s, i) => {
            const items = shown.filter((o) => (o.status === 'rejected' ? i === 1 : o.stage === i));
            return (
              <div key={i} className={`col tone-${s.tone}`}>
                <div className="col-head">
                  <span><b>{i + 1}</b> {s.title}</span>
                  <em>{items.length}</em>
                </div>
                <div className="cards">
                  {items.length === 0 && <p className="empty">Nothing at this step</p>}
                  {items.slice(0, i === 7 ? 6 : 50).map(card)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card scroll">
          <table className="list stack">
            <thead>
              <tr><th>Order</th><th>Fault</th><th>Asset</th><th>Priority</th><th>Step</th><th>Next</th><th>SLA</th><th>Age</th></tr>
            </thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={8} className="muted">No work orders match.</td></tr>}
              {shown.map((o) => (
                <tr key={o.id} onClick={() => onOpen(o.id)} className={waitingOn(o, role) ? 'mine' : ''}>
                  <td data-l="Order"><button type="button" className="link" onClick={() => onOpen(o.id)}>{o.id}</button></td>
                  <td data-l="Fault">{String(o.data[0]?.fault)}</td>
                  <td data-l="Asset">{assetById(o.assetId).name}</td>
                  <td data-l="Priority"><span className={`prio ${prioClass(o.data[1]?.priority)}`}>{prioLabel(o.data[1]?.priority)}</span></td>
                  <td data-l="Step">{o.status === 'rejected' ? 'Rejected' : `${o.stage + 1}. ${STAGES[o.stage].title}`}</td>
                  <td data-l="Next">{who(o, role).text}</td>
                  <td data-l="SLA">{sla(o).label ? <span className={`sla s-${sla(o).state}`}>{sla(o).label}</span> : '—'}</td>
                  <td data-l="Age">{o.status === 'closed' ? fmtDay(o.ts[7]) : fmtHours(downtimeHours(o))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted foot-note">Showing {shown.length} of {orders.length} orders across {ASSETS.length} assets.</p>
    </div>
  );
}
