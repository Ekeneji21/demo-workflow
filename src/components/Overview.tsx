import { useState } from 'react';
import { ASSETS, D, PLANT, ROLES, STAGES, WorkOrder, assetById, fmtHours, waitingOn } from '../data';
import { SPEEDS, type Dispatch, type State } from '../store';
import { assetState, downtimeHours, period, sla } from '../metrics';
import { now } from '../clock';

/** Average time each step took over the last 90 days. */
function stageTimes(orders: WorkOrder[]) {
  const since = now() - 90 * D;
  return STAGES.map((_, n) => {
    if (n === 0) return NaN;
    const xs = orders.filter((o) => o.ts[n] && o.ts[n - 1] && o.ts[0] >= since).map((o) => (o.ts[n] - o.ts[n - 1]) / 3600e3);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
  });
}

/** Change against the previous period. `good` says which direction is an improvement. */
function Delta({ cur, prev, good, fmt }: { cur: number; prev: number; good: 'up' | 'down'; fmt: (n: number) => string }) {
  if (!isFinite(cur) || !isFinite(prev) || Math.abs(cur - prev) < 1e-9) return <em className="delta">no change vs previous 30 days</em>;
  const up = cur > prev;
  const better = up === (good === 'up');
  return <em className={`delta ${better ? 'better' : 'worse'}`}>{up ? '▲' : '▼'} {fmt(Math.abs(cur - prev))} vs previous 30 days</em>;
}

export function Overview({ state, dispatch, role, onOpen, onTour, touring }: {
  state: State; dispatch: Dispatch; role: string; onOpen: (id: string) => void; onTour: () => void; touring: boolean;
}) {
  const { orders, sim, events } = state;
  const t = now();
  const live = orders.filter((o) => o.status === 'open' && o.stage < 7);
  const times = stageTimes(orders);
  const slowest = times.reduce((b, x, i) => (x > (times[b] || 0) ? i : b), 1);
  const mine = live.filter((o) => waitingOn(o, role));
  const me = ROLES.find((r) => r.id === role)!;
  const [sel, setSel] = useState<number | null>(null);
  const cur = period(orders, t - 30 * D, t);
  const prev = period(orders, t - 60 * D, t - 30 * D);
  const down = ASSETS.filter((a) => assetState(a.id, orders) === 'Down').length;
  const breached = live.filter((o) => sla(o).state === 'breach').length;
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  const pts = (n: number) => `${(n * 100).toFixed(1)} pts`;
  const d = new Date(state.clock);

  return (
    <div className="page">
      <div className="page-head split">
        <div>
          <h1>Overview</h1>
          <p className="muted">{PLANT.site} · {d.getHours() >= 6 && d.getHours() < 18 ? 'Day shift' : 'Night shift'} · {d.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
        </div>
        <div className="simbar" aria-label="Simulation">
          <span className="simbar-l">Simulation</span>
          <button type="button" className={sim.running ? 'dark' : 'primary'} onClick={() => dispatch({ type: 'sim', running: !sim.running })}>
            {sim.running ? 'Pause' : 'Play'}
          </button>
          <div className="seg" role="group" aria-label="Simulation speed">
            {SPEEDS.map((x) => (
              <button key={x.v} type="button" className={sim.speed === x.v ? 'on' : ''} aria-pressed={sim.speed === x.v} onClick={() => dispatch({ type: 'sim', speed: x.v })}>{x.label}</button>
            ))}
          </div>
          <button type="button" className="ghost" onClick={onTour} disabled={touring}>{touring ? 'Walkthrough running…' : 'Walk through one work order'}</button>
        </div>
      </div>

      <div className="kpis">
        <div className="kpi">
          <span>Availability, 30 days</span>
          <strong>{pct(cur.availability)}</strong>
          <Delta cur={cur.availability} prev={prev.availability} good="up" fmt={pts} />
        </div>
        <div className="kpi">
          <span>Equipment down now</span>
          <strong className={down ? 'bad' : ''}>{down} <small>of {ASSETS.length}</small></strong>
          <em className="delta">{down ? ASSETS.filter((a) => assetState(a.id, orders) === 'Down').map((a) => a.id).join(', ') : 'all running'}</em>
        </div>
        <div className="kpi">
          <span>Open work orders</span>
          <strong>{live.length}</strong>
          <em className={`delta ${breached ? 'worse' : ''}`}>{breached ? `${breached} past SLA` : 'all within SLA'}</em>
        </div>
        <div className="kpi">
          <span>Mean time to repair, 30 days</span>
          <strong>{fmtHours(cur.mttr)}</strong>
          <Delta cur={cur.mttr} prev={prev.mttr} good="down" fmt={fmtHours} />
        </div>
        <div className="kpi">
          <span>Restored within SLA, 30 days</span>
          <strong>{isFinite(cur.sla) ? pct(cur.sla) : '—'}</strong>
          <Delta cur={cur.sla} prev={prev.sla} good="up" fmt={pts} />
        </div>
      </div>

      <div className="ov">
        <section className="card">
          <div className="card-head">
            <h2>Maintenance workflow</h2>
            <span className="muted">{live.length} open · select a step for details</span>
          </div>
          <ol className="chart">
            {STAGES.map((s, i) => {
              const here = i === 7
                ? orders.filter((o) => o.status === 'closed').sort((a, b) => b.ts[7] - a.ts[7]).slice(0, 3)
                : live.filter((o) => o.stage === i);
              const forMe = here.some((o) => waitingOn(o, role));
              const open = sel === i;
              return (
                <li key={i} className={`node${here.length && i < 7 ? ' busy' : ''}${open ? ' open' : ''}`}>
                  <button type="button" className="node-main" aria-expanded={open} onClick={() => setSel(open ? null : i)}>
                    <span className="node-n">{i + 1}</span>
                    <span className="node-text">
                      <strong>{s.title}</strong>
                      <span>{s.sub}</span>
                    </span>
                    <span className="node-meta">
                      {forMe && <span className="you">Your action</span>}
                      <span className="cnt">{i === 7 ? `${here.length} recent` : here.length}</span>
                    </span>
                  </button>
                  {!open && here.length > 0 && i < 7 && (
                    <div className="tokens">
                      {here.map((o) => (
                        <button key={`${o.id}-${o.stage}`} type="button" className={`token s-${sla(o).state}`} onClick={() => onOpen(o.id)} title={String(o.data[0]?.fault)}>
                          {o.id} · {o.assetId}
                        </button>
                      ))}
                    </div>
                  )}
                  {open && (
                    <div className="node-detail">
                      <div className="nd-facts">
                        <div><span>Done by</span><strong>{s.role}</strong></div>
                        <div><span>Average time, 90 days</span><strong>{i === 0 ? 'At scan' : fmtHours(times[i])}{i === slowest ? ' (slowest step)' : ''}</strong></div>
                        <div><span>Next</span><strong>{i === 7 ? 'Asset history updated' : STAGES[i + 1].title}</strong></div>
                      </div>
                      {here.length === 0 && <p className="muted">No work orders at this step.</p>}
                      <ul className="nd-list">
                        {here.map((o) => {
                          const sl = sla(o);
                          return (
                            <li key={o.id}>
                              <div>
                                <strong>{o.id} · {assetById(o.assetId).name}</strong>
                                <span className="muted">{String(o.data[0]?.fault)} · {String(o.data[1]?.priority || 'Not prioritised')} · {fmtHours(downtimeHours(o))}</span>
                                {sl.label && i < 7 && <span className={`sla s-${sl.state}`}>{sl.label}</span>}
                              </div>
                              <div className="nd-act">
                                <button type="button" className="ghost sm" onClick={() => onOpen(o.id)}>Open</button>
                                {i < 7 && <button type="button" className="ghost sm" onClick={() => dispatch({ type: 'auto', id: o.id, advance: true })}>Move to step {i + 2}</button>}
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
        </section>

        <aside className="ov-side">
          <section className="card">
            <div className="card-head">
              <h2>Your queue</h2>
              <span className="muted">{me.title}</span>
            </div>
            {mine.length === 0 && <p className="muted">Nothing is waiting on you.</p>}
            <ul className="queue">
              {mine.slice(0, 6).map((o) => {
                const sl = sla(o);
                return (
                  <li key={o.id}>
                    <button type="button" onClick={() => onOpen(o.id)}>
                      <span className="q-top"><strong>{o.id} · {o.assetId}</strong>{sl.label && <span className={`sla s-${sl.state}`}>{sl.label}</span>}</span>
                      <span className="q-fault">{String(o.data[0]?.fault)}</span>
                      <span className="muted">Step {o.stage + 2}: {STAGES[o.stage + 1].title}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Activity</h2>
              {sim.running && <span className="live">Live</span>}
            </div>
            {events.length === 0 && <p className="muted">Press Play to run the plant. Breakdowns and each step will appear here.</p>}
            <ul className="feed">
              {[...events].sort((a, b) => b.ts - a.ts).slice(0, 10).map((e, i) => (
                <li key={`${e.ts}-${i}`} className={`e-${e.kind}`}>
                  <span className="muted">{new Date(e.ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
                  {e.id ? <button type="button" onClick={() => onOpen(e.id!)}>{e.text}</button> : <span>{e.text}</span>}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
