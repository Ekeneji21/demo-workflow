import { useState } from 'react';
import { ASSETS, D, STAGES, WorkOrder, assetById, fmtHours } from '../data';
import { SPEEDS, type Dispatch, type State } from '../store';
import { assetState, lossFactor } from '../metrics';
import { randomRequest } from '../sim';
import { now } from '../clock';

/** Average simulated time each stage took over the last 90 days of completed steps. */
function stageTimes(orders: WorkOrder[]) {
  const since = now() - 90 * D;
  return STAGES.map((_, n) => {
    if (n === 0) return NaN;
    const xs = orders.filter((o) => o.ts[n] && o.ts[n - 1] && o.ts[0] >= since).map((o) => (o.ts[n] - o.ts[n - 1]) / 3600e3);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
  });
}

export function Workflow({ state, dispatch, onOpen, onTour, touring }: {
  state: State; dispatch: Dispatch; onOpen: (id: string) => void; onTour: () => void; touring: boolean;
}) {
  const { orders, sim, events } = state;
  const [inject, setInject] = useState(ASSETS[0].id);
  const times = stageTimes(orders);
  const bottleneck = times.reduce((b, t, i) => (t > (times[b] || 0) ? i : b), 1);
  const live = orders.filter((o) => o.status === 'open');

  return (
    <section className="band wf">
      <div className="wf-flow">
        <div className="toolbar">
          <h2>Complete maintenance workflow</h2>
          <p className="muted">Every work order moves through these eight steps in order. Click an order to open it.</p>
        </div>
        <ol className="chart">
          {STAGES.map((s, i) => {
            const here = i === 7
              ? orders.filter((o) => o.status === 'closed').sort((a, b) => b.ts[7] - a.ts[7]).slice(0, 3)
              : live.filter((o) => o.stage === i);
            return (
              <li key={i} className={`node tone-${s.tone}${here.length && i < 7 ? ' busy' : ''}`}>
                <div className="node-main">
                  <span className="node-n">{i + 1}</span>
                  <div className="node-text">
                    <strong>{s.title}</strong>
                    <span>{s.sub}</span>
                  </div>
                  <div className="node-meta">
                    <span className="role">{s.role}</span>
                    {i > 0 && (
                      <span className={i === bottleneck ? 'slow' : ''}>
                        avg {fmtHours(times[i])}{i === bottleneck ? ' · slowest step' : ''}
                      </span>
                    )}
                  </div>
                </div>
                <div className="tokens">
                  {here.map((o) => (
                    <button key={`${o.id}-${o.stage}`} type="button" className={`token${o.data[1]?.priority === 'P1 Critical' ? ' hot' : ''}`} onClick={() => onOpen(o.id)} title={String(o.data[0]?.fault)}>
                      {o.id} · {assetById(o.assetId).name}
                    </button>
                  ))}
                  {here.length === 0 && <span className="none">{i === 7 ? 'No closed orders yet' : 'Clear'}</span>}
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <aside className="wf-side">
        <div className="sim">
          <div className="sim-head">
            <div>
              <h3>Plant simulator</h3>
              <span className="muted">Sim time {new Date(state.clock).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <span className={`pulse${sim.running ? ' on' : ''}`}>{sim.running ? 'Running' : 'Paused'}</span>
          </div>
          <p className="muted">Speeds up time, raises random breakdowns and has each role complete its step, so orders flow through the workflow on their own.</p>
          <div className="sim-row">
            <button type="button" className="primary" onClick={() => dispatch({ type: 'sim', running: !sim.running })}>
              {sim.running ? 'Pause simulation' : 'Start simulation'}
            </button>
            <div className="seg" role="group" aria-label="Simulation speed">
              {SPEEDS.map((x) => (
                <button key={x.v} type="button" className={sim.speed === x.v ? 'on' : ''} aria-pressed={sim.speed === x.v} onClick={() => dispatch({ type: 'sim', speed: x.v })}>{x.label}</button>
              ))}
            </div>
          </div>
          <label className="check" htmlFor="sim-breakdowns">
            <input id="sim-breakdowns" type="checkbox" checked={sim.breakdowns} onChange={(e) => dispatch({ type: 'sim', breakdowns: e.target.checked })} />
            <span>Random breakdowns</span>
          </label>
          <div className="sim-row">
            <select id="sim-inject" aria-label="Asset to break down" value={inject} onChange={(e) => setInject(e.target.value)}>
              {ASSETS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <button type="button" className="ghost" onClick={() => { const r = randomRequest(inject); dispatch({ type: 'create', assetId: r.assetId, values: r.values }); }}>
              Inject breakdown
            </button>
          </div>
          <button type="button" className="ghost wide" onClick={onTour} disabled={touring}>
            {touring ? 'Walkthrough running…' : 'Walk through one work order, step by step'}
          </button>
        </div>

        <div className="floor">
          <h3>Plant floor</h3>
          <ul>
            {ASSETS.map((a) => {
              const st = assetState(a.id, orders);
              const o = live.find((x) => x.assetId === a.id && x.stage < 6);
              const out = o ? Math.round(a.rate * (1 - lossFactor(o))) : a.rate;
              return (
                <li key={a.id} className={`m m-${st.split(' ')[0].toLowerCase()}`}>
                  <div className="m-top">
                    <strong>{a.name}</strong>
                    <span>{st}</span>
                  </div>
                  <div className="m-bar"><i style={{ width: `${(out / a.rate) * 100}%` }} /></div>
                  <span className="muted">{out.toLocaleString()} of {a.rate.toLocaleString()} {a.unit}/h</span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="feed">
          <h3>Live events</h3>
          {events.length === 0 && <p className="muted">Start the simulation or inject a breakdown to see events here.</p>}
          <ul>
            {[...events].sort((a, b) => b.ts - a.ts).slice(0, 14).map((e, i) => (
              <li key={`${e.ts}-${i}`} className={`e-${e.kind}`}>
                <span className="muted">{new Date(e.ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
                {e.id ? <button type="button" onClick={() => onOpen(e.id!)}>{e.text}</button> : <span>{e.text}</span>}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </section>
  );
}
