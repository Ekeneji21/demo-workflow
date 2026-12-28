import { useState } from 'react';
import { ROLES, STAGES } from '../data';

export function SignIn({ onEnter }: { onEnter: (role: string) => void }) {
  const [role, setRole] = useState('Supervisor');
  return (
    <div className="signin">
      <section className="si-art">
        <div className="si-in">
          <div className="brand">
            <span className="mark">MW</span>
            <strong>Maintenance workflow</strong>
          </div>
          <h1>Every breakdown, from QR scan to release, in one view.</h1>
          <p>Built around how a filling and packing plant works: supervisor review, safe isolation, functional testing, authorised release and a full asset history.</p>
          <ol className="si-steps" aria-label="The eight-step maintenance workflow">
            {STAGES.map((st, i) => (
              <li key={i} className={`tone-${st.tone}`}>
                <span className="node-n">{i + 1}</span>
                <div>
                  <strong>{st.title}</strong>
                  <span>{st.sub}</span>
                </div>
              </li>
            ))}
          </ol>
          <p className="si-note">Includes a plant simulator with random breakdowns, a guided walkthrough, and downtime, MTBF and production-loss reporting.</p>
        </div>
      </section>
      <section className="si-form">
        <form className="si-card" onSubmit={(e) => { e.preventDefault(); onEnter(role); }}>
          <h2>Welcome back</h2>
          <p className="muted">Demo pharmaceutical plant</p>
          <label className="lab" htmlFor="si-role">Sign in as</label>
          <select id="si-role" value={role} onChange={(e) => setRole(e.target.value)}>
            {ROLES.map((r) => <option key={r.id} value={r.id}>{r.title} · {r.name}</option>)}
          </select>
          <button type="submit" className="primary wide">Enter demo</button>
          <p className="muted">Demonstration with sample data. No real accounts or plant connection.</p>
        </form>
      </section>
    </div>
  );
}
