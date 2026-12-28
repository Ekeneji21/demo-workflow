import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ASSETS, Asset, WorkOrder, fmtDay, fmtHours, money } from '../data';
import { assetState, assetStats, downtimeHours } from '../metrics';

function QR({ text }: { text: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(text, { margin: 1, width: 240, color: { dark: '#1b1b1a', light: '#ffffff' } }).then(setSrc).catch(() => setSrc(''));
  }, [text]);
  return src ? <img className="qr" src={src} alt={`QR tag for ${text}`} /> : <div className="qr" />;
}

const CRIT: Record<string, string> = { A: 'Critical', B: 'High', C: 'Medium' };

function AssetCard({ a, orders, onReport, onOpen }: { a: Asset; orders: WorkOrder[]; onReport: (id: string) => void; onOpen: (id: string) => void }) {
  const st = assetState(a.id, orders);
  const s = assetStats(a.id, orders);
  const history = orders.filter((o) => o.assetId === a.id && o.status !== 'rejected').sort((x, y) => y.ts[0] - x.ts[0]).slice(0, 3);
  return (
    <article className="asset">
      <div className="asset-art">
        <span className="tag">{a.id}</span>
        <span className={`chip s-${st.split(' ')[0].toLowerCase()}`}>{st}</span>
        <QR text={`ASSET:${a.id}`} />
      </div>
      <h3>{a.name}</h3>
      <span className="muted">{a.area} · {a.maker}</span>
      <div className="stats3">
        <div><strong>{(s.availability * 100).toFixed(1)}%</strong><span>Availability</span></div>
        <div><strong>{CRIT[a.criticality]}</strong><span>Criticality</span></div>
        <div><strong>{fmtHours(s.mtbf)}</strong><span>MTBF</span></div>
      </div>
      <div className="stats3">
        <div><strong>{fmtHours(s.mttr)}</strong><span>MTTR</span></div>
        <div><strong>{money(s.cost)}</strong><span>Cost, 90 days</span></div>
        <div><strong>{s.lost >= 1e4 ? `${Math.round(s.lost / 1000)}k` : s.lost.toLocaleString()}</strong><span>{a.unit} lost</span></div>
      </div>
      <ul className="history">
        {history.length === 0 && <li className="muted">No work orders in the last 90 days</li>}
        {history.map((o) => (
          <li key={o.id}>
            <button type="button" onClick={() => onOpen(o.id)}>
              <span className="muted">{fmtDay(o.ts[0])}</span>
              <span className="h-fault">{String(o.data[0]?.fault)}</span>
              <span className="muted">{o.status === 'closed' ? fmtHours(downtimeHours(o)) : 'Open'}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="ghost wide" onClick={() => onReport(a.id)}>Scan QR · report fault</button>
    </article>
  );
}

export function Assets(props: { orders: WorkOrder[]; onReport: (id: string) => void; onOpen: (id: string) => void }) {
  const [area, setArea] = useState('All');
  const areas = ['All', ...Array.from(new Set(ASSETS.map((a) => a.area)))];
  return (
    <div className="page">
      <div className="page-head">
        <h1>Equipment register</h1>
        <p className="muted">Every tagged asset, its QR code, reliability and service history · sample plant data</p>
      </div>
      <div className="tabs pills">
        {areas.map((x) => (
          <button key={x} type="button" className={area === x ? 'on' : ''} onClick={() => setArea(x)}>{x}</button>
        ))}
      </div>
      <div className="assets">
        {ASSETS.filter((a) => area === 'All' || a.area === area).map((a) => <AssetCard key={a.id} a={a} {...props} />)}
      </div>
    </div>
  );
}
