import { useState } from 'react';
import { PLANT, ROLES, STAGES } from '../data';

export function SignIn({ onEnter }: { onEnter: (role: string) => void }) {
  const [role, setRole] = useState('Supervisor');
  return (
    <div className="signin">
      <section className="si-art">
        <div className="si-in">
          <div className="brand">
            <span className="mark">N</span>
            <div>
              <strong>{PLANT.company}</strong>
              <span>{PLANT.site} · Maintenance</span>
            </div>
          </div>
          <h1>Maintenance workflow</h1>
          <p>Every breakdown follows the same eight steps, from the operator's QR scan to authorised release.</p>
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
          
        </div>
      </section>
      <section className="si-form">
        <form className="si-card" onSubmit={(e) => { e.preventDefault(); onEnter(role); }}>
          <h2>Sign in</h2>
          <p className="muted">Choose a role to see the workflow from that person's side.</p>
          <label className="lab" htmlFor="si-role">Sign in as</label>
          <select id="si-role" value={role} onChange={(e) => setRole(e.target.value)}>
            {ROLES.map((r) => <option key={r.id} value={r.id}>{r.title} · {r.name}</option>)}
          </select>
          <button type="submit" className="primary wide">Enter demo</button>
          <p className="muted">Demo environment. {PLANT.company} is fictional and all data is sample data.</p>
        </form>
      </section>
    </div>
  );
}
