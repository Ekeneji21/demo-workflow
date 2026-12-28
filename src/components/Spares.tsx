import { useState } from 'react';
import { SPARES, assetById, fmtDay, money } from '../data';
import type { Dispatch, State } from '../store';

export function Spares({ state, dispatch }: { state: State; dispatch: Dispatch }) {
  const [only, setOnly] = useState(false);
  const rows = SPARES.map((p) => {
    const qty = state.stock[p.no] ?? 0;
    const st = qty === 0 ? 'Out of stock' : qty <= p.min ? 'Low' : 'In stock';
    return { p, qty, st, po: state.onOrder[p.no] };
  }).filter((r) => !only || r.st !== 'In stock');
  const value = SPARES.reduce((s, p) => s + (state.stock[p.no] ?? 0) * p.cost, 0);
  const low = SPARES.filter((p) => (state.stock[p.no] ?? 0) <= p.min).length;

  return (
    <div className="page">
      <div className="page-head split">
        <div>
          <h1>Spares</h1>
          <p className="muted">Parts recorded on a repair are taken from stock automatically</p>
        </div>
        <label className="check inline" htmlFor="sp-low">
          <input id="sp-low" type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />
          <span>Only low or out of stock</span>
        </label>
      </div>
      <div className="kpis three">
        <div className="kpi"><span>Stock value</span><strong>{money(value)}</strong></div>
        <div className="kpi"><span>At or below minimum</span><strong className={low ? 'bad' : ''}>{low}</strong></div>
        <div className="kpi"><span>Purchase orders open</span><strong>{Object.keys(state.onOrder).length}</strong></div>
      </div>
      <div className="card scroll">
        <table className="list stack">
          <thead><tr><th>Part</th><th>Used on</th><th>Bin</th><th>On hand</th><th>Status</th><th>On order</th><th></th></tr></thead>
          <tbody>
            {rows.map(({ p, qty, st, po }) => (
              <tr key={p.no}>
                <td data-l="Part"><strong>{p.no}</strong> {p.name}<br /><span className="muted">{money(p.cost)} each · lead time {p.lead} d</span></td>
                <td data-l="Used on">{p.assets.map((a) => assetById(a).name).join(', ')}</td>
                <td data-l="Bin">{p.bin}</td>
                <td data-l="On hand">
                  <div className="stock"><strong>{qty}</strong><span className="muted">min {p.min}</span></div>
                  <div className="stock-bar"><i className={st === 'In stock' ? '' : 'low'} style={{ width: `${Math.min(100, (qty / Math.max(1, p.min * 3)) * 100)}%` }} /></div>
                </td>
                <td data-l="Status"><span className={`chip ${st === 'Out of stock' ? 's-down' : st === 'Low' ? 's-fault' : 's-running'}`}>{st}</span></td>
                <td data-l="On order">{po ? <>{po.po} · {po.qty} due {fmtDay(po.eta)}</> : '—'}</td>
                <td data-l="">
                  {!po && qty <= p.min && (
                    <button type="button" className="ghost sm" onClick={() => dispatch({ type: 'reorder', no: p.no, qty: Math.max(1, p.min * 3 - qty) })}>
                      Reorder {Math.max(1, p.min * 3 - qty)}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
