import { useCallback, useEffect, useRef, useState } from 'react';
import { ASSETS, ROLES, initials, waitingOn } from './data';
import { useStore } from './store';
import { assetState } from './metrics';
import { randomRequest } from './sim';
import { Overview } from './components/Overview';
import { Board } from './components/Board';
import { Assets } from './components/Assets';
import { RequestForm } from './components/RequestForm';
import { WorkOrderPanel } from './components/WorkOrderPanel';
import { SignIn } from './components/SignIn';

type View = 'overview' | 'work-orders' | 'equipment';
const VIEWS: { id: View; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'work-orders', label: 'Work orders' },
  { id: 'equipment', label: 'Equipment' },
];

const ROLE_KEY = 'maintenance-workflow-role';

const readHash = (): View => {
  const h = location.hash.slice(1);
  return (VIEWS.some((v) => v.id === h) ? h : 'overview') as View;
};

function loadRole(): string | null {
  try {
    const r = sessionStorage.getItem(ROLE_KEY);
    return ROLES.some((x) => x.id === r) ? r : null;
  } catch {
    return null;
  }
}

export function App() {
  const { state, dispatch } = useStore();
  const [role, setRoleState] = useState<string | null>(loadRole);
  const [view, setView] = useState<View>(readHash);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null | false>(false);
  const [toast, setToast] = useState('');
  const [menu, setMenu] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [tour, setTour] = useState<string | null>(null);
  const openRef = useRef<string | null>(null);
  openRef.current = openId;

  const setRole = (r: string | null) => {
    setRoleState(r);
    try {
      if (r) sessionStorage.setItem(ROLE_KEY, r);
      else sessionStorage.removeItem(ROLE_KEY);
    } catch {
      /* ignore */
    }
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
    setTimeout(() => setToast(''), 3400);
  };

  // App clock: real time while paused, accelerated while the simulator runs.
  const speed = state.sim.running ? state.sim.speed : 0;
  useEffect(() => {
    const t = setInterval(() => dispatch({ type: 'tick', dt: speed ? speed * 60e3 : 1000, skip: openRef.current }), 1000);
    return () => clearInterval(t);
  }, [speed, dispatch]);

  // Guided walkthrough: one work order advances a step every two seconds with its panel open.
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

  const close = useCallback(() => {
    setOpenId(null);
    setTour(null);
  }, []);

  if (!role) return <SignIn onEnter={(r) => { setRole(r); go('overview'); scrollTo(0, 0); }} />;

  const me = ROLES.find((r) => r.id === role)!;
  const live = state.orders.filter((o) => o.status === 'open' && o.stage < 7);
  const downAssets = ASSETS.filter((a) => assetState(a.id, state.orders) === 'Down');
  const mine = live.filter((o) => waitingOn(o, role)).length;
  const testing = live.filter((o) => o.stage === 3 || o.stage === 4).length;
  const release = live.filter((o) => o.stage === 5).length;
  const open = state.orders.find((o) => o.id === openId);
  const d = new Date(state.clock);
  const clockText = d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const shift = d.getHours() >= 6 && d.getHours() < 18 ? 'Day shift' : 'Night shift';

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="mark">MW</span>
          <div>
            <strong>Maintenance workflow</strong>
            <span>Demo pharmaceutical plant</span>
          </div>
        </div>
        <nav aria-label="Views">
          {VIEWS.map((v) => (
            <a key={v.id} href={`#${v.id}`} className={view === v.id ? 'on' : ''} onClick={(e) => { e.preventDefault(); go(v.id); }}>
              {v.label}
              {v.id === 'work-orders' && live.length > 0 && <span className="dot-n">{live.length}</span>}
              {v.id === 'equipment' && downAssets.length > 0 && <span className="dot-n">{downAssets.length}</span>}
            </a>
          ))}
        </nav>
        <div className="top-right">
          <button type="button" className="primary" onClick={() => setReporting(null)}>+ Report fault</button>
          <div className="user">
            <button type="button" className="user-btn" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <b>{initials(me.name)}</b>
              <span><strong>{me.name}</strong><em>{me.title}</em></span>
            </button>
            {menu && (
              <div className="menu" role="menu">
                <span className="muted">Switch role</span>
                {ROLES.map((r) => (
                  <button key={r.id} type="button" role="menuitemradio" aria-checked={r.id === role} className={r.id === role ? 'on' : ''} onClick={() => { setRole(r.id); setMenu(false); }}>
                    {r.title} · {r.name}
                  </button>
                ))}
                <hr />
                {confirmReset ? (
                  <button type="button" onClick={() => { dispatch({ type: 'reset' }); setConfirmReset(false); setMenu(false); setOpenId(null); flash('Demo data restored'); }}>Confirm: reset all demo data</button>
                ) : (
                  <button type="button" onClick={() => setConfirmReset(true)}>Reset demo data</button>
                )}
                <button type="button" onClick={() => { setMenu(false); setRole(null); }}>Sign out</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="status">
        <span className="site"><strong>Main plant</strong> {shift} · {clockText}{state.sim.running ? ' · simulated' : ''}</span>
        <button type="button" className="spill red" onClick={() => go('equipment')}>Equipment down {downAssets.length}{downAssets.length ? ` · ${downAssets.map((a) => a.id).join(', ')}` : ''}</button>
        <button type="button" className="spill blue" onClick={() => go('work-orders')}>Open jobs {live.length}</button>
        <button type="button" className="spill amb" onClick={() => go('work-orders')}>Waiting on you {mine}</button>
        <button type="button" className="spill brn" onClick={() => go('work-orders')}>In repair {testing}</button>
        <button type="button" className="spill grn" onClick={() => go('work-orders')}>Awaiting release {release}</button>
        {state.sim.running && <span className="spill live">Simulator running</span>}
      </div>

      <main>
        {view === 'overview' && <Overview state={state} dispatch={dispatch} role={role} onOpen={setOpenId} onTour={startTour} touring={!!tour} />}
        {view === 'work-orders' && <Board orders={state.orders} role={role} onOpen={setOpenId} />}
        {view === 'equipment' && <Assets orders={state.orders} onOpen={setOpenId} onReport={(id) => setReporting(id)} />}
      </main>

      <footer className="foot">
        Demonstration with sample data: names, readings, rates, costs and history are illustrative, and production losses are simulated. Changes are kept in this browser only.
      </footer>

      {reporting !== false && (
        <div className="scrim center" onMouseDown={(e) => e.target === e.currentTarget && setReporting(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Report a fault">
            <button type="button" className="ghost sm x" onClick={() => setReporting(false)}>Close</button>
            <RequestForm
              scanned={reporting}
              operator={role === 'Operator' ? me.name : ''}
              dispatch={dispatch}
              onDone={() => {
                const id = `WO-${state.nextId}`;
                setReporting(false);
                setOpenId(id);
                flash('Request submitted. It is waiting for supervisor review.');
              }}
            />
          </div>
        </div>
      )}
      {open && <WorkOrderPanel touring={tour === open.id} wo={open} orders={state.orders} dispatch={dispatch} onClose={close} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
