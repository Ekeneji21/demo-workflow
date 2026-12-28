import { useState } from 'react';
import { ASSETS, D, ROLES, STAGES, WorkOrder, assetById, fmtHours, money, waitingOn } from '../data';
import { SPEEDS, type Dispatch, type State } from '../store';
import { assetState, assetStats, downtimeHours, fleetStats, lossFactor, unitsLost } from '../metrics';
import { randomRequest } from '../sim';
import { now } from '../clock';

const PHASES = [
  { tone: 'req', label: 'Request and planning', stages: [0, 1, 2] },
  { tone: 'work', label: 'Work and repair', stages: [3, 4] },
  { tone: 'test', label: 'Functional testing', stages: [5] },
  { tone: 'rel', label: 'Release', stages: [6] },
];

/** Average time each step took over the last 90 days. */
function stageTimes(orders: WorkOrder[]) {
  const since = now() - 90 * D;
  return STAGES.map((_, n) => {
    if (n === 0) return NaN;
    const xs = orders.filter((o) => o.ts[n] && o.ts[n - 1] && o.ts[0] >= since).map((o) => (o.ts[n] - o.ts[n - 1]) / 3600e3);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
  });
}

const age = (o: WorkOrder) => fmtHours(downtimeHours(o));

export function Overview({ state, dispatch, role, onOpen, onTour, touring }: {
  state: State; dispatch: Dispatch; role: string; onOpen: (id: string) => void; onTour: () => void; touring: boolean;
}) {
  const { orders, sim, events } = state;
  const live = orders.filter((o) => o.status === 'open' && o.stage < 7);
  const k = fleetStats(orders);
  const times = stageTimes(orders);
  const slowest = times.reduce((b, t, i) => (t > (times[b] || 0) ? i : b), 1);
  const mine = live.filter((o) => waitingOn(o, role));
  const me = ROLES.find((r) => r.id === role)!;
  const [sel, setSel] = useState<number | null>(() => {
    const first = live.find((o) => waitingOn(o, role));
    return first ? first.stage : null;
  });
  const [inject, setInject] = useState(ASSETS[0].id);
  const month = orders.filter((o) => o.status !== 'rejected' && o.ts[0] >= now() - 30 * D).reduce((s, o) => s + downtimeHours(o), 0);
  const notAvail = ASSETS.filter((a) => assetState(a.id, orders) === 'Down').length;
  const lost = orders.filter((o) => o.ts[0] >= now() - 30 * D).reduce((s, o) => s + unitsLost(o), 0);

  const phaseCounts = PHASES.map((p) => live.filter((o) => p.stages.includes(o.stage)).length);
  const total = phaseCounts.reduce((a, b) => a + b, 0);
  let acc = 0;
  const C = 2 * Math.PI * 42;

  const down = ASSETS.map((a) => ({ a, h: assetStats(a.id, orders).down })).sort((x, y) => y.h - x.h);
  const maxDown = Math.max(1, ...down.map((d) => d.h));

  return (
    <div className="page">
      <section className="hero">
        <div className="hero-text">
          <h1>{live.length} work orders in progress across {ASSETS.length} production assets</h1>
          <p>
            {mine.length ? `${mine.length} step${mine.length > 1 ? 's' : ''} waiting on you as ${me.title.toLowerCase()}.` : `Nothing is waiting on you as ${me.title.toLowerCase()}.`} Every fault follows the same eight controlled steps.
          </p>
        </div>
        <div className="kpis">
          <div><span>Equipment availability</span><strong>{(k.availability * 100).toFixed(1)}%</strong><em>last 90 days</em></div>
          <div><span>Equipment not available</span><strong className={notAvail ? 'alert' : ''}>{notAvail}</strong><em>of {ASSETS.length} assets</em></div>
          <div><span>Open work orders</span><strong>{k.open}</strong><em>{live.filter((o) => o.data[1]?.priority === 'P1 Critical').length} critical</em></div>
          <div><span>Downtime this month</span><strong>{fmtHours(month)}</strong><em>all equipment</em></div>
          <div><span>MTTR, 90 days</span><strong>{fmtHours(k.mttr)}</strong><em>request to release</em></div>
          <div><span>Output lost, 30 days</span><strong>{lost >= 1e5 ? `${Math.round(lost / 1000)}k` : lost.toLocaleString()}</strong><em>units · cost {money(k.cost30)}</em></div>
        </div>
      </section>

      <div className="ov">
        {/* ---------- Left column ---------- */}
        <div className="ov-left">
          <div className="card">
            <h3>Needs attention</h3>
            {mine.length === 0 && <p className="muted">No steps are waiting on {me.title.toLowerCase()} right now.</p>}
            <ul className="attn">
              {mine.slice(0, 5).map((o) => {
                const n = o.stage + 1;
                return (
                  <li key={o.id}>
                    <button type="button" onClick={() => onOpen(o.id)} className={`tone-${STAGES[n].tone}`}>
                      <span className="badge-n">{n + 1}</span>
                      <span>
                        <strong>{o.assetId} · {String(o.data[0]?.fault)}</strong>
                        <em>{STAGES[n].title} · your action</em>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* ---------- Centre: interactive workflow ---------- */}
        <div className="ov-mid">
          <div className="card">
            <div className="card-head">
              <h3>Maintenance workflow <span className="muted">· live · click a step</span></h3>
              <span className="muted">{live.length} open</span>
            </div>
            <ol className="chart">
              {STAGES.map((s, i) => {
                const here = i === 7
                  ? orders.filter((o) => o.status === 'closed').sort((a, b) => b.ts[7] - a.ts[7]).slice(0, 4)
                  : live.filter((o) => o.stage === i);
                const forMe = here.some((o) => waitingOn(o, role));
                const open = sel === i;
                return (
                  <li key={i} className={`node tone-${s.tone}${here.length && i < 7 ? ' busy' : ''}${open ? ' open' : ''}`}>
                    <button type="button" className="node-main" aria-expanded={open} onClick={() => setSel(open ? null : i)}>
                      <span className="node-n">{i + 1}</span>
                      <span className="node-text">
                        <strong>{s.title}</strong>
                        <span>{s.sub}</span>
                      </span>
                      <span className="node-meta">
                        {forMe && <span className="you">Your action</span>}
                        <span className="cnt">{here.length}{i === 7 ? ' recent' : ''}</span>
                      </span>
                    </button>
                    {!open && here.length > 0 && (
                      <div className="tokens">
                        {here.map((o) => (
                          <button key={`${o.id}-${o.stage}`} type="button" className={`token${o.data[1]?.priority === 'P1 Critical' ? ' hot' : ''}`} onClick={() => onOpen(o.id)} title={String(o.data[0]?.fault)}>
                            {o.id} · {o.assetId}
                          </button>
                        ))}
                      </div>
                    )}
                    {open && (
                      <div className="node-detail">
                        <div className="nd-facts">
                          <div><span>Done by</span><strong>{s.role}</strong></div>
                          <div><span>Average time</span><strong>{i === 0 ? 'At scan' : fmtHours(times[i])}{i === slowest ? ' · slowest' : ''}</strong></div>
                          <div><span>{i === 7 ? 'Closed, 90 days' : 'Next step'}</span><strong>{i === 7 ? k.closed : STAGES[i + 1].title}</strong></div>
                        </div>
                        {here.length === 0 && <p className="muted">No work orders are at this step. {i === 0 ? 'Report a fault or inject a breakdown to add one.' : ''}</p>}
                        <ul className="nd-list">
                          {here.map((o) => {
                            const a = assetById(o.assetId);
                            const pr = o.data[1]?.priority as string | undefined;
                            return (
                              <li key={o.id}>
                                <div>
                                  <strong>{o.id} · {a.name}</strong>
                                  <span className="muted">{String(o.data[0]?.fault)} · {pr ? pr : 'Not yet prioritised'} · {age(o)}</span>
                                </div>
                                <div className="nd-act">
                                  <button type="button" className="ghost sm" onClick={() => onOpen(o.id)}>Open</button>
                                  {i < 7 && (
                                    <button type="button" className="dark sm" onClick={() => dispatch({ type: 'auto', id: o.id, advance: true })} title={`Simulate ${STAGES[i + 1].role} completing this step`}>
                                      Move to step {i + 2}
                                    </button>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="pair">
            <div className="card">
              <h3>Open jobs by phase</h3>
              <div className="donut-wrap">
                <svg viewBox="0 0 100 100" className="donut" role="img" aria-label={`${total} open jobs by phase`}>
                  <circle cx="50" cy="50" r="42" className="d-bg" />
                  {PHASES.map((p, i) => {
                    const len = total ? (phaseCounts[i] / total) * C : 0;
                    const el = <circle key={p.tone} cx="50" cy="50" r="42" className={`d-seg tone-${p.tone}`} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} />;
                    acc += len;
                    return el;
                  })}
                  <text x="50" y="55" textAnchor="middle">{total}</text>
                </svg>
                <ul className="legend">
                  {PHASES.map((p, i) => (
                    <li key={p.tone} className={`tone-${p.tone}`}><i />{p.label}<strong>{phaseCounts[i]}</strong></li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="card">
              <h3>Downtime by asset, 90 days</h3>
              <ul className="bars">
                {down.map(({ a, h }) => (
                  <li key={a.id}>
                    <span>{a.name}</span>
                    <div><i style={{ width: `${(h / maxDown) * 100}%` }} /></div>
                    <strong>{fmtHours(h)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* ---------- Right column: simulator ---------- */}
        <aside className="ov-right">
          <div className="card sim">
            <div className="card-head">
              <h3>Plant simulator</h3>
              <span className={`pill-st${sim.running ? ' on' : ''}`}>{sim.running ? 'Running' : 'Paused'}</span>
            </div>
            <p className="muted">Speeds up time, raises random breakdowns and plays each role, so orders move through the workflow on their own. Sim time {new Date(state.clock).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.</p>
            <button type="button" className="primary wide" onClick={() => dispatch({ type: 'sim', running: !sim.running })}>
              {sim.running ? 'Pause simulation' : 'Start simulation'}
            </button>
            <div className="seg" role="group" aria-label="Simulation speed">
              {SPEEDS.map((x) => (
                <button key={x.v} type="button" className={sim.speed === x.v ? 'on' : ''} aria-pressed={sim.speed === x.v} onClick={() => dispatch({ type: 'sim', speed: x.v })}>{x.label}</button>
              ))}
            </div>
            <label className="check" htmlFor="sim-breakdowns">
              <input id="sim-breakdowns" type="checkbox" checked={sim.breakdowns} onChange={(e) => dispatch({ type: 'sim', breakdowns: e.target.checked })} />
              <span>Random breakdowns</span>
            </label>
            <div className="row">
              <select id="sim-inject" aria-label="Asset to break down" value={inject} onChange={(e) => setInject(e.target.value)}>
                {ASSETS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              <button type="button" className="ghost" onClick={() => { const r = randomRequest(inject); dispatch({ type: 'create', assetId: r.assetId, values: r.values }); setSel(0); }}>
                Inject breakdown
              </button>
            </div>
            <button type="button" className="ghost wide" onClick={onTour} disabled={touring}>
              {touring ? 'Walkthrough running…' : 'Walk through one work order'}
            </button>
          </div>

          <div className="card">
            <h3>Plant floor</h3>
            <ul className="floor">
              {ASSETS.map((a) => {
                const st = assetState(a.id, orders);
                const o = live.find((x) => x.assetId === a.id && x.stage < 6);
                const out = o ? Math.round(a.rate * (1 - lossFactor(o))) : a.rate;
                return (
                  <li key={a.id} className={`m m-${st.split(' ')[0].toLowerCase()}`}>
                    <div className="m-top"><strong>{a.name}</strong><span className="chip">{st}</span></div>
                    <div className="m-bar"><i style={{ width: `${(out / a.rate) * 100}%` }} /></div>
                    <span className="muted">{out.toLocaleString()} / {a.rate.toLocaleString()} {a.unit} per hour</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="card">
            <h3>Live events</h3>
            {events.length === 0 && <p className="muted">Start the simulation or inject a breakdown to see events here.</p>}
            <ul className="feed">
              {[...events].sort((a, b) => b.ts - a.ts).slice(0, 12).map((e, i) => (
                <li key={`${e.ts}-${i}`} className={`e-${e.kind}`}>
                  <span className="muted">{new Date(e.ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
                  {e.id ? <button type="button" onClick={() => onOpen(e.id!)}>{e.text}</button> : <span>{e.text}</span>}
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
