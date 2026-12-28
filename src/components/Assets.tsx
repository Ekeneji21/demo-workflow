import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ASSETS, Asset, D, PM_TASKS, WorkOrder, assetById, fmtDay, fmtHours, money } from '../data';
import { now } from '../clock';
import { assetState, assetStats, downtimeHours } from '../metrics';

function QR({ text }: { text: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(text, { margin: 1, width: 240, color: { dark: '#1b1b1a', light: '#ffffff' } }).then(setSrc).catch(() => setSrc(''));
  }, [text]);
  return src ? <img className="qr" src={src} alt={`QR tag for ${text}`} /> : <div className="qr" />;
}

const CRIT: Record<string, string> = { A: 'Critical', B: 'High', C: 'Medium' };

function AssetCard({ a, orders, onReport, onOpen }: { a: Asset; orders: WorkOrder[]; onReport: (id: string) => void; onOpen: (id: string) => void }) {
  const st = assetState(a.id, orders);
  const s = assetStats(a.id, orders);
  const history = orders.filter((o) => o.assetId === a.id && o.status !== 'rejected').sort((x, y) => y.ts[0] - x.ts[0]).slice(0, 3);
  return (
    <article className="asset">
      <div className="asset-art">
        <span className="tag">{a.id}</span>
        <span className={`chip s-${st.split(' ')[0].toLowerCase()}`}>{st}</span>
        <QR text={`ASSET:${a.id}`} />
      </div>
      <h3>{a.name}</h3>
      <span className="muted">{a.area} · {a.maker}</span>
      <div className="stats3">
        <div><strong>{(s.availability * 100).toFixed(1)}%</strong><span>Availability</span></div>
        <div><strong>{CRIT[a.criticality]}</strong><span>Criticality</span></div>
        <div><strong>{fmtHours(s.mtbf)}</strong><span>MTBF</span></div>
      </div>
      <div className="stats3">
        <div><strong>{fmtHours(s.mttr)}</strong><span>MTTR</span></div>
        <div><strong>{money(s.cost)}</strong><span>Cost, 90 days</span></div>
        <div><strong>{s.lost >= 1e4 ? `${Math.round(s.lost / 1000)}k` : s.lost.toLocaleString()}</strong><span>{a.unit} lost</span></div>
      </div>
      <ul className="history">
        {history.length === 0 && <li className="muted">No work orders in the last 90 days</li>}
        {history.map((o) => (
          <li key={o.id}>
            <button type="button" onClick={() => onOpen(o.id)}>
              <span className="muted">{fmtDay(o.ts[0])}</span>
              <span className="h-fault">{String(o.data[0]?.fault)}</span>
              <span className="muted">{o.status === 'closed' ? fmtHours(downtimeHours(o)) : 'Open'}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="ghost wide" onClick={() => onReport(a.id)}>Scan QR · report fault</button>
    </article>
  );
}

function PmTable({ orders, pmDone, onRaise, onOpen }: { orders: WorkOrder[]; pmDone: Record<string, number>; onRaise: (id: string) => void; onOpen: (id: string) => void }) {
  const t = now();
  const rows = PM_TASKS.map((p) => {
    const due = (pmDone[p.id] ?? t) + p.every * D;
    const days = Math.floor((due - t) / D);
    const wo = orders.find((o) => o.status === 'open' && o.data[0]?.pmId === p.id);
    return { p, due, days, wo };
  }).sort((a, b) => a.due - b.due);
  const overdue = rows.filter((r) => r.days < 0).length;
  return (
    <>
      <p className="muted pm-sum">{overdue} overdue · {rows.filter((r) => r.days >= 0 && r.days <= 7).length} due in the next 7 days · {PM_TASKS.length} tasks</p>
      <div className="card scroll">
        <table className="list stack">
          <thead><tr><th>Task</th><th>Asset</th><th>Every</th><th>Last done</th><th>Next due</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.map(({ p, due, days, wo }) => (
              <tr key={p.id}>
                <td data-l="Task"><strong>{p.id}</strong> {p.title}<br /><span className="muted">{p.skill} · {p.hours} h</span></td>
                <td data-l="Asset">{assetById(p.assetId).name}</td>
                <td data-l="Every">{p.every} days</td>
                <td data-l="Last done">{fmtDay(pmDone[p.id] ?? t)}</td>
                <td data-l="Next due">{fmtDay(due)}</td>
                <td data-l="Status">
                  <span className={`chip ${days < 0 ? 's-down' : days <= 7 ? 's-fault' : 's-running'}`}>
                    {days < 0 ? `Overdue ${-days} d` : days === 0 ? 'Due today' : days <= 7 ? `Due in ${days} d` : 'Scheduled'}
                  </span>
                </td>
                <td data-l="">
                  {wo ? <button type="button" className="link" onClick={() => onOpen(wo.id)}>{wo.id} open</button>
                    : <button type="button" className="ghost sm" onClick={() => onRaise(p.id)}>Raise work order</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function Assets(props: { orders: WorkOrder[]; pmDone: Record<string, number>; onRaisePm: (id: string) => void; onReport: (id: string) => void; onOpen: (id: string) => void }) {
  const [tab, setTab] = useState<'assets' | 'pm'>('assets');
  const [area, setArea] = useState('All');
  const areas = ['All', ...Array.from(new Set(ASSETS.map((a) => a.area)))];
  return (
    <div className="page">
      <div className="page-head split">
        <div>
          <h1>Equipment</h1>
          <p className="muted">Tagged assets, their condition and their preventive maintenance plan</p>
        </div>
        <div className="seg" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'assets'} className={tab === 'assets' ? 'on' : ''} onClick={() => setTab('assets')}>Assets</button>
          <button type="button" role="tab" aria-selected={tab === 'pm'} className={tab === 'pm' ? 'on' : ''} onClick={() => setTab('pm')}>Preventive maintenance</button>
        </div>
      </div>
      {tab === 'pm' ? (
        <PmTable orders={props.orders} pmDone={props.pmDone} onRaise={props.onRaisePm} onOpen={props.onOpen} />
      ) : (
        <>
          <div className="tabs pills">
            {areas.map((x) => (
              <button key={x} type="button" className={area === x ? 'on' : ''} onClick={() => setArea(x)}>{x}</button>
            ))}
          </div>
          <div className="assets">
            {ASSETS.filter((a) => area === 'All' || a.area === area).map((a) => <AssetCard key={a.id} a={a} orders={props.orders} onReport={props.onReport} onOpen={props.onOpen} />)}
          </div>
        </>
      )}
    </div>
  );
}
