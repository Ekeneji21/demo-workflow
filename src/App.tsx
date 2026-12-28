import { useCallback, useEffect, useRef, useState } from 'react';
import { ASSETS, D, PLANT, PM_TASKS, ROLES, SPARES, initials, signerFor, waitingOn } from './data';
import { useStore } from './store';
import { assetState, sla } from './metrics';
import { randomRequest } from './sim';
import { Overview } from './components/Overview';
import { Board } from './components/Board';
import { Assets } from './components/Assets';
import { RequestForm } from './components/RequestForm';
import { WorkOrderPanel } from './components/WorkOrderPanel';
import { SignIn } from './components/SignIn';
import { Spares } from './components/Spares';
import { Reports } from './components/Reports';

type View = 'overview' | 'work-orders' | 'equipment' | 'spares' | 'reports';
const VIEWS: { id: View; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'work-orders', label: 'Work orders' },
  { id: 'equipment', label: 'Equipment' },
  { id: 'spares', label: 'Spares' },
  { id: 'reports', label: 'Reports' },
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
  const [bell, setBell] = useState(false);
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
  const signer = `${me.name} (${me.title})`;
  const live = state.orders.filter((o) => o.status === 'open' && o.stage < 7);
  const downAssets = ASSETS.filter((a) => assetState(a.id, state.orders) === 'Down');
  const lowStock = SPARES.filter((p) => (state.stock[p.no] ?? 0) <= p.min && !state.onOrder[p.no]);
  const pmOverdue = PM_TASKS.filter((p) => (state.pmDone[p.id] ?? 0) + p.every * D < state.clock && !state.orders.some((o) => o.status === 'open' && o.data[0]?.pmId === p.id));
  const open = state.orders.find((o) => o.id === openId);

  // Alerts for the signed-in role: SLA problems, steps waiting on them, low stock and overdue maintenance.
  const alerts = [
    ...live.filter((o) => sla(o).state === 'breach').map((o) => ({ k: `b${o.id}`, sev: 'bad', text: `${o.id} ${o.assetId}: ${sla(o).label}`, go: () => setOpenId(o.id) })),
    ...live.filter((o) => sla(o).state === 'risk').map((o) => ({ k: `r${o.id}`, sev: 'warn', text: `${o.id} ${o.assetId}: ${sla(o).label}`, go: () => setOpenId(o.id) })),
    ...live.filter((o) => waitingOn(o, role)).map((o) => ({ k: `w${o.id}`, sev: 'info', text: `${o.id} ${o.assetId} is waiting on you`, go: () => setOpenId(o.id) })),
    ...lowStock.map((p) => ({ k: `s${p.no}`, sev: 'warn', text: `${p.name} low: ${state.stock[p.no] ?? 0} left, minimum ${p.min}`, go: () => go('spares') })),
    ...pmOverdue.map((p) => ({ k: `p${p.id}`, sev: 'warn', text: `${p.id} preventive maintenance overdue`, go: () => go('equipment') })),
  ];

  const count: Partial<Record<View, number>> = { 'work-orders': live.length, equipment: downAssets.length, spares: lowStock.length };

  return (
    <div className="app">
      <aside className="side">
        <div className="brand">
          <span className="mark">N</span>
          <div>
            <strong>{PLANT.company}</strong>
            <span>{PLANT.site} · {PLANT.code}</span>
          </div>
        </div>
        <nav aria-label="Main">
          {VIEWS.map((v) => (
            <a key={v.id} href={`#${v.id}`} className={view === v.id ? 'on' : ''} onClick={(e) => { e.preventDefault(); go(v.id); }}>
              <span>{v.label}</span>
              {!!count[v.id] && <span className={`dot-n${v.id === 'equipment' ? ' bad' : ''}`}>{count[v.id]}</span>}
            </a>
          ))}
        </nav>
        <p className="side-note">Demo environment with sample data</p>
      </aside>

      <div className="main">
        <header className="top">
          <button type="button" className="primary" onClick={() => setReporting(null)}>Report a fault</button>
          <div className="top-right">
            <div className="pop">
              <button type="button" className="ghost bell" aria-expanded={bell} aria-label={`Alerts, ${alerts.length}`} onClick={() => { setBell(!bell); setMenu(false); }}>
                Alerts {alerts.length > 0 && <span className="dot-n bad">{alerts.length}</span>}
              </button>
              {bell && (
                <div className="menu wide-menu" role="menu">
                  <span className="muted">Alerts for {me.title.toLowerCase()}</span>
                  {alerts.length === 0 && <p className="muted pad">No alerts.</p>}
                  {alerts.slice(0, 12).map((a) => (
                    <button key={a.k} type="button" className={`alert-${a.sev}`} onClick={() => { a.go(); setBell(false); }}>{a.text}</button>
                  ))}
                </div>
              )}
            </div>
            <div className="pop">
              <button type="button" className="user-btn" aria-expanded={menu} onClick={() => { setMenu(!menu); setBell(false); }}>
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

        <main>
          {view === 'overview' && <Overview state={state} dispatch={dispatch} role={role} onOpen={setOpenId} onTour={startTour} touring={!!tour} />}
          {view === 'work-orders' && <Board orders={state.orders} role={role} onOpen={setOpenId} />}
          {view === 'equipment' && (
            <Assets orders={state.orders} pmDone={state.pmDone} onOpen={setOpenId} onReport={(id) => setReporting(id)}
              onRaisePm={(id) => { const wo = `WO-${state.nextId}`; dispatch({ type: 'raisePm', pmId: id, by: me.name }); setOpenId(wo); }} />
          )}
          {view === 'spares' && <Spares state={state} dispatch={dispatch} />}
          {view === 'reports' && <Reports orders={state.orders} />}
        </main>

        <footer className="foot">
          {PLANT.company} is a fictional company. Names, readings, rates, costs and history are sample data, and production losses are simulated. Changes are kept in this browser only.
        </footer>
      </div>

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
      {open && <WorkOrderPanel touring={tour === open.id} wo={open} orders={state.orders} dispatch={dispatch} onClose={close} signer={tour === open.id ? signerFor('Supervisor') : signer} stock={state.stock} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
