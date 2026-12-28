import { useCallback, useEffect, useState } from 'react';
import { ASSETS, STAGES, fmtHours, money } from './data';
import { useStore } from './store';
import { fleetStats } from './metrics';
import { Board } from './components/Board';
import { Assets } from './components/Assets';
import { RequestForm } from './components/RequestForm';
import { WorkOrderPanel } from './components/WorkOrderPanel';

type View = 'board' | 'assets' | 'new-request';
const VIEWS: { id: View; label: string }[] = [
  { id: 'board', label: 'Work orders' },
  { id: 'assets', label: 'Assets' },
  { id: 'new-request', label: 'Report a fault' },
];

const readHash = (): View => {
  const h = location.hash.slice(1);
  return (VIEWS.some((v) => v.id === h) ? h : 'board') as View;
};

export function App() {
  const { state, dispatch } = useStore();
  const [view, setView] = useState<View>(readHash);
  const [openId, setOpenId] = useState<string | null>(null);
  const [scanned, setScanned] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    const f = () => setView(readHash());
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);

  const go = (v: View) => {
    location.hash = v;
    setView(v);
  };

  const flash = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(''), 3200);
  };

  const close = useCallback(() => setOpenId(null), []);
  const k = fleetStats(state.orders);
  const open = state.orders.find((o) => o.id === openId);
  const inFlight = state.orders.filter((o) => o.status === 'open' && o.stage < 7);

  return (
    <>
      <header className="top">
        <div className="brand">
          <span className="mark">MW</span>
          <div>
            <strong>Maintenance workflow</strong>
            <span>Plant engineering</span>
          </div>
        </div>
        <nav aria-label="Views">
          {VIEWS.map((v) => (
            <a key={v.id} href={`#${v.id}`} className={view === v.id ? 'on' : ''} onClick={(e) => { e.preventDefault(); go(v.id); }}>
              {v.label}
            </a>
          ))}
        </nav>
        {confirmReset ? (
          <div className="reset">
            <span>Reset all demo data?</span>
            <button type="button" className="ghost sm" onClick={() => { dispatch({ type: 'reset' }); setConfirmReset(false); setOpenId(null); flash('Demo data restored'); }}>Reset</button>
            <button type="button" className="ghost sm" onClick={() => setConfirmReset(false)}>Cancel</button>
          </div>
        ) : (
          <button type="button" className="ghost sm" onClick={() => setConfirmReset(true)}>Reset demo</button>
        )}
      </header>

      <section className="hero">
        <div className="hero-in">
          <div className="hero-text">
            <h1>{k.open} work orders in progress across {ASSETS.length} production assets</h1>
            <p>Every fault follows the same eight controlled steps, from QR request to authorised release and close-out.</p>
          </div>
          <div className="kpis">
            <div><span>Open work orders</span><strong>{k.open}</strong></div>
            <div><span>Assets down now</span><strong className={k.down ? 'alert' : ''}>{k.down}</strong></div>
            <div><span>MTTR, 90 days</span><strong>{fmtHours(k.mttr)}</strong></div>
            <div><span>Fleet availability</span><strong>{(k.availability * 100).toFixed(1)}%</strong></div>
            <div><span>Maintenance cost, 30 days</span><strong>{money(k.cost30)}</strong></div>
          </div>
        </div>
        <ol className="flow" aria-label="Open work orders by stage">
          {STAGES.map((s, i) => {
            const c = i === 7 ? k.closed : inFlight.filter((o) => o.stage === i).length;
            return (
              <li key={i} className={`tone-${s.tone}`}>
                <span className="f-n">{i + 1}</span>
                <span className="f-t">{s.title}</span>
                <strong>{c}<small>{i === 7 ? ' closed' : ' open'}</small></strong>
              </li>
            );
          })}
        </ol>
      </section>

      <main>
        {view === 'board' && <Board orders={state.orders} onOpen={setOpenId} />}
        {view === 'assets' && (
          <Assets orders={state.orders} onOpen={setOpenId} onReport={(id) => { setScanned(id); go('new-request'); }} />
        )}
        {view === 'new-request' && (
          <RequestForm scanned={scanned} dispatch={dispatch} onDone={() => { const id = `WO-${state.nextId}`; setScanned(null); go('board'); setOpenId(id); flash('Request submitted. It is waiting for supervisor review.'); }} />
        )}
      </main>

      <footer className="foot">
        <span>Demo with sample data: names, readings, costs and history are illustrative. Changes are kept in this browser only.</span>
      </footer>

      {open && <WorkOrderPanel wo={open} orders={state.orders} dispatch={dispatch} onClose={close} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
