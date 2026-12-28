import { useCallback, useEffect, useRef, useState } from 'react';
import { ASSETS, STAGES, fmtHours, money } from './data';
import { useStore } from './store';
import { fleetStats, unitsLost } from './metrics';
import { Workflow } from './components/Workflow';
import { randomRequest } from './sim';
import { Board } from './components/Board';
import { Assets } from './components/Assets';
import { RequestForm } from './components/RequestForm';
import { WorkOrderPanel } from './components/WorkOrderPanel';

type View = 'workflow' | 'board' | 'assets' | 'new-request';
const VIEWS: { id: View; label: string }[] = [
  { id: 'workflow', label: 'Workflow' },
  { id: 'board', label: 'Work orders' },
  { id: 'assets', label: 'Assets' },
  { id: 'new-request', label: 'Report a fault' },
];

const readHash = (): View => {
  const h = location.hash.slice(1);
  return (VIEWS.some((v) => v.id === h) ? h : 'workflow') as View;
};

export function App() {
  const { state, dispatch } = useStore();
  const [view, setView] = useState<View>(readHash);
  const [openId, setOpenId] = useState<string | null>(null);
  const [scanned, setScanned] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [tour, setTour] = useState<string | null>(null);
  const openRef = useRef<string | null>(null);
  openRef.current = openId;

  // App clock: real time while paused, accelerated while the simulator runs.
  const speed = state.sim.running ? state.sim.speed : 0;
  useEffect(() => {
    const t = setInterval(() => dispatch({ type: 'tick', dt: speed ? speed * 60e3 : 1000, skip: openRef.current }), 1000);
    return () => clearInterval(t);
  }, [speed, dispatch]);

  // Guided walkthrough: one work order advances a stage every two seconds with its panel open.
  const tourWo = state.orders.find((o) => o.id === tour);
  const tourDone = !tourWo || tourWo.status !== 'open';
  useEffect(() => {
    if (!tour) return;
    if (tourDone) {
      setTour(null);
      flash('Walkthrough complete: the work order is closed and the asset history is updated.');
      return;
    }
    const t = setTimeout(() => dispatch({ type: 'auto', id: tour, fail: false, advance: true }), 2200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour, tourDone, tourWo?.stage]);

  const startTour = () => {
    const busy = new Set(state.orders.filter((o) => o.status === 'open' && o.stage < 6).map((o) => o.assetId));
    const free = ASSETS.find((a) => !busy.has(a.id)) || ASSETS[0];
    const r = randomRequest(free.id);
    const id = `WO-${state.nextId}`;
    dispatch({ type: 'create', assetId: r.assetId, values: r.values });
    setOpenId(id);
    setTour(id);
  };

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

  const close = useCallback(() => { setOpenId(null); setTour(null); }, []);
  const lost = state.orders.filter((o) => o.ts[0] >= state.clock - 30 * 864e5).reduce((s, o) => s + unitsLost(o), 0);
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
            <div><span>Output lost, 30 days</span><strong>{lost >= 1e5 ? `${Math.round(lost / 1000)}k` : lost.toLocaleString()} units</strong></div>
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
        {view === 'workflow' && <Workflow state={state} dispatch={dispatch} onOpen={setOpenId} onTour={startTour} touring={!!tour} />}
        {view === 'board' && <Board orders={state.orders} onOpen={setOpenId} />}
        {view === 'assets' && (
          <Assets orders={state.orders} onOpen={setOpenId} onReport={(id) => { setScanned(id); go('new-request'); }} />
        )}
        {view === 'new-request' && (
          <RequestForm scanned={scanned} dispatch={dispatch} onDone={() => { const id = `WO-${state.nextId}`; setScanned(null); go('board'); setOpenId(id); flash('Request submitted. It is waiting for supervisor review.'); }} />
        )}
      </main>

      <footer className="foot">
        <span>Demo with sample data: names, readings, costs and history are illustrative. Production rates and losses are simulated. Changes are kept in this browser only.</span>
      </footer>

      {open && <WorkOrderPanel touring={tour === open.id} wo={open} orders={state.orders} dispatch={dispatch} onClose={close} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
