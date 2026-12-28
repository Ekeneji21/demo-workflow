import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ASSETS, Asset, WorkOrder, fmtDay, fmtHours, money } from '../data';
import { assetState, assetStats, downtimeHours } from '../metrics';

function QR({ text }: { text: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(text, { margin: 1, width: 240, color: { dark: '#0f172a', light: '#ffffff' } }).then(setSrc).catch(() => setSrc(''));
  }, [text]);
  return src ? <img className="qr" src={src} alt={`QR code for ${text}`} /> : <div className="qr" />;
}

function AssetCard({ a, orders, onReport, onOpen }: { a: Asset; orders: WorkOrder[]; onReport: (id: string) => void; onOpen: (id: string) => void }) {
  const st = assetState(a.id, orders);
  const s = assetStats(a.id, orders);
  const history = orders
    .filter((o) => o.assetId === a.id && o.status !== 'rejected')
    .sort((x, y) => y.ts[0] - x.ts[0])
    .slice(0, 4);
  return (
    <article className="asset">
      <div className="asset-top">
        <div>
          <span className="muted">{a.id} · {a.area} · {a.maker}</span>
          <h3>{a.name}</h3>
          <span className={`state s-${st.split(' ')[0].toLowerCase()}`}>{st}</span>
          <span className="crit">Criticality {a.criticality}</span>
        </div>
        <QR text={`ASSET:${a.id}`} />
      </div>
      <div className="asset-stats">
        <div><span>Availability</span><strong>{(s.availability * 100).toFixed(1)}%</strong></div>
        <div><span>MTBF</span><strong>{fmtHours(s.mtbf)}</strong></div>
        <div><span>MTTR</span><strong>{fmtHours(s.mttr)}</strong></div>
        <div><span>Cost</span><strong>{money(s.cost)}</strong></div>
      </div>
      <div className="avail"><i style={{ width: `${Math.max(0, s.availability * 100)}%` }} /></div>
      <h4>Asset history</h4>
      <ul className="history">
        {history.length === 0 && <li className="muted">No work orders in the last 90 days</li>}
        {history.map((o) => (
          <li key={o.id}>
            <button type="button" onClick={() => onOpen(o.id)}>
              <span>{fmtDay(o.ts[0])}</span>
              <span className="h-fault">{String(o.data[0]?.fault)}</span>
              <span>{o.status === 'closed' ? fmtHours(downtimeHours(o)) : 'Open'}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="primary wide" onClick={() => onReport(a.id)}>Scan QR and report a fault</button>
    </article>
  );
}

export function Assets(props: { orders: WorkOrder[]; onReport: (id: string) => void; onOpen: (id: string) => void }) {
  return (
    <section className="band">
      <div className="toolbar">
        <h2>Asset register</h2>
        <p className="muted">Each asset carries a QR tag. Scanning it opens a fault request with the asset and location filled in.</p>
      </div>
      <div className="assets">
        {ASSETS.map((a) => <AssetCard key={a.id} a={a} {...props} />)}
      </div>
    </section>
  );
}
