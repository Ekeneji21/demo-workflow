import { useMemo, useState } from 'react';
import { ASSETS, STAGES, WorkOrder, assetById, fmtDay, fmtHours } from '../data';
import { downtimeHours } from '../metrics';

const prioClass = (p?: unknown) => (typeof p === 'string' ? `p${p[1]}` : 'p0');

export function Board({ orders, onOpen }: { orders: WorkOrder[]; onOpen: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [asset, setAsset] = useState('');

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return orders.filter((o) => {
      if (o.status === 'rejected') return false;
      if (asset && o.assetId !== asset) return false;
      if (!t) return true;
      const a = assetById(o.assetId);
      return [o.id, a.name, a.id, String(o.data[0]?.fault), String(o.data[0]?.operator)].join(' ').toLowerCase().includes(t);
    });
  }, [orders, q, asset]);

  return (
    <section className="band">
      <div className="toolbar">
        <h2>Work order board</h2>
        <div className="filters">
          <input id="board-search" type="search" placeholder="Search work orders, faults, operators" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search work orders" />
          <select id="board-asset" value={asset} onChange={(e) => setAsset(e.target.value)} aria-label="Filter by asset">
            <option value="">All assets</option>
            {ASSETS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
      </div>
      <div className="board" tabIndex={0} aria-label="Work orders by stage">
        {STAGES.map((s, i) => {
          let items = shown.filter((o) => o.stage === i);
          // The last column shows the most recently closed orders only.
          if (i === 7) items = items.sort((a, b) => b.ts[7] - a.ts[7]).slice(0, 4);
          return (
            <div key={i} className={`col tone-${s.tone}`}>
              <div className="col-head">
                <span className="num">{i + 1}</span>
                <div>
                  <strong>{s.title}</strong>
                  <span>{s.sub}</span>
                </div>
                <em>{i === 7 ? shown.filter((o) => o.stage === 7).length : items.length}</em>
              </div>
              <div className="cards">
                {items.length === 0 && <p className="empty">Nothing at this stage</p>}
                {items.map((o) => {
                  const a = assetById(o.assetId);
                  const pr = o.data[1]?.priority as string | undefined;
                  return (
                    <button key={o.id} type="button" className="card" onClick={() => onOpen(o.id)}>
                      <div className="card-top">
                        <span className="muted">{o.id}</span>
                        <span className={`prio ${prioClass(pr)}`}>{pr ? pr.slice(0, 2) : 'New'}</span>
                      </div>
                      <strong>{a.name}</strong>
                      <span className="fault">{String(o.data[0]?.fault)}</span>
                      <div className="card-foot">
                        <span>{i === 7 ? `Closed ${fmtDay(o.ts[7])}` : i < 7 && STAGES[i + 1] ? `Next: ${STAGES[i + 1].role}` : ''}</span>
                        <span>{fmtHours(downtimeHours(o))}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
