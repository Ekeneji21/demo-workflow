import { useState } from 'react';
import { ASSETS, D, STAGES, WorkOrder, assetById, fmtHours, repairCost } from '../data';
import { assetStats, causes, downtimeHours, months } from '../metrics';
import { now } from '../clock';

type Row = { label: string; value: number; text: string };

function Bars({ rows, accent }: { rows: Row[]; accent?: number }) {
  const max = Math.max(1e-9, ...rows.map((r) => r.value));
  return (
    <ul className="bars">
      {rows.map((r, i) => (
        <li key={r.label}>
          <span>{r.label}</span>
          <div><i className={i === accent ? 'hi' : ''} style={{ width: `${(r.value / max) * 100}%` }} /></div>
          <strong>{r.text}</strong>
        </li>
      ))}
    </ul>
  );
}

function Columns({ rows }: { rows: Row[] }) {
  const max = Math.max(1e-9, ...rows.map((r) => r.value));
  return (
    <div className="cols">
      {rows.map((r, i) => (
        <div key={r.label} className={i === rows.length - 1 ? 'cur' : ''}>
          <strong>{r.text}</strong>
          <div className="col-bar"><i style={{ height: `${Math.max(2, (r.value / max) * 100)}%` }} /></div>
          <span>{r.label}</span>
        </div>
      ))}
    </div>
  );
}

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

function toCsv(orders: WorkOrder[]) {
  const head = ['Work order', 'Asset', 'Asset name', 'Fault', 'Type', 'Priority', 'Root cause', 'Status', 'Step', 'Requested', 'Released', 'Downtime h', 'Labour h', 'Cost'];
  const rows = orders.map((o) => [
    o.id, o.assetId, assetById(o.assetId).name, o.data[0]?.fault, o.data[0]?.faultType, o.data[1]?.priority, o.data[4]?.cause, o.status,
    STAGES[o.stage].title, new Date(o.ts[0]).toISOString(), o.ts[6] ? new Date(o.ts[6]).toISOString() : '',
    downtimeHours(o).toFixed(2), o.data[4]?.hours ?? '', repairCost(o.data[4]),
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

export function Reports({ orders }: { orders: WorkOrder[] }) {
  const [copied, setCopied] = useState('');
  const m = months(orders);
  const t = now();
  const top = causes(orders, t - 90 * D);
  const byAsset = ASSETS.map((a) => ({ a, s: assetStats(a.id, orders) })).sort((x, y) => y.s.down - x.s.down);
  const first = m[0];
  const last = m[m.length - 2] || m[m.length - 1]; // last full month
  const change = isFinite(first.mttr) && isFinite(last.mttr) ? Math.round((1 - last.mttr / first.mttr) * 100) : 0;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toCsv(orders));
      setCopied('Copied. Paste it into Excel or Google Sheets.');
    } catch {
      setCopied('Copy is blocked here. Select the table in List view instead.');
    }
    setTimeout(() => setCopied(''), 4000);
  };

  return (
    <div className="page">
      <div className="page-head split">
        <div>
          <h1>Reports</h1>
          <p className="muted">Last six months · {orders.filter((o) => o.ts[0] >= t - 182 * D).length} work orders</p>
        </div>
        <div className="row-end">
          {copied && <span className="muted">{copied}</span>}
          <button type="button" className="ghost" onClick={copy}>Copy work orders as CSV</button>
        </div>
      </div>

      {change > 0 && (
        <div className="callout">
          Mean time to repair fell {change}% from {first.label} ({fmtHours(first.mttr)}) to {last.label} ({fmtHours(last.mttr)}).
        </div>
      )}

      <div className="rep">
        <section className="card"><h2>Downtime per month, hours</h2><Columns rows={m.map((x) => ({ label: x.label, value: x.down, text: `${Math.round(x.down)} h` }))} /></section>
        <section className="card"><h2>Mean time to repair</h2><Columns rows={m.map((x) => ({ label: x.label, value: x.mttr || 0, text: fmtHours(x.mttr) }))} /></section>
        <section className="card"><h2>Restored within SLA</h2><Columns rows={m.map((x) => ({ label: x.label, value: x.sla || 0, text: isFinite(x.sla) ? `${Math.round(x.sla * 100)}%` : '—' }))} /></section>
        <section className="card"><h2>Maintenance cost</h2><Columns rows={m.map((x) => ({ label: x.label, value: x.cost, text: `$${(x.cost / 1000).toFixed(1)}k` }))} /></section>
        <section className="card wide2">
          <h2>Failure causes, 90 days</h2>
          <Bars accent={0} rows={top.map(([c, n]) => ({ label: c, value: n, text: `${n} jobs` }))} />
        </section>
        <section className="card wide2">
          <h2>Downtime by asset, 90 days</h2>
          <Bars accent={0} rows={byAsset.map(({ a, s }) => ({ label: a.name, value: s.down, text: fmtHours(s.down) }))} />
        </section>
      </div>
    </div>
  );
}
