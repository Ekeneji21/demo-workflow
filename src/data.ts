// Domain model, reference data and sample seed for the maintenance workflow demo.

export type Asset = {
  id: string;
  name: string;
  area: string;
  maker: string;
  criticality: 'A' | 'B' | 'C';
  /** Sample nominal output per hour, used by the production-loss simulation. */
  rate: number;
  unit: string;
};

export type Part = { name: string; qty: number; cost: number };

export type StageData = Record<string, string | boolean | number | Part[] | undefined>;

export type Status = 'open' | 'closed' | 'rejected';

export type WorkOrder = {
  id: string;
  assetId: string;
  /** Index of the last completed stage (0 = request submitted, 7 = closed). */
  stage: number;
  status: Status;
  /** Completion time of each stage, by stage index. */
  ts: Record<number, number>;
  /** Saved values of each completed stage, by stage index. */
  data: Record<number, StageData>;
  /** Unsaved values of the stage in progress, by stage index. */
  draft: Record<number, StageData>;
  log: { ts: number; text: string }[];
};

export const ASSETS: Asset[] = [
  { id: 'TF-01', name: 'Tube Filler', area: 'Filling hall A', maker: 'Line 1', criticality: 'A', rate: 3000, unit: 'tubes' },
  { id: 'VF-01', name: 'Vial Filler', area: 'Sterile suite', maker: 'Line 2', criticality: 'A', rate: 6000, unit: 'vials' },
  { id: 'BF-01', name: 'Bottle Filler', area: 'Filling hall B', maker: 'Line 3', criticality: 'A', rate: 4800, unit: 'bottles' },
  { id: 'BP-01', name: 'Bottle Packer', area: 'Packing hall', maker: 'Line 3', criticality: 'B', rate: 900, unit: 'cases' },
  { id: 'VP-01', name: 'Vial Packer', area: 'Packing hall', maker: 'Line 2', criticality: 'B', rate: 5000, unit: 'vials' },
  { id: 'F30-01', name: '30ml Filler', area: 'Filling hall B', maker: 'Line 4', criticality: 'B', rate: 3600, unit: 'bottles' },
  { id: 'BT-01', name: 'Biotools', area: 'QC laboratory', maker: 'Lab', criticality: 'C', rate: 40, unit: 'samples' },
];

export const assetById = (id: string) => ASSETS.find((a) => a.id === id)!;

export type Stage = { title: string; sub: string; role: string; tone: 'req' | 'work' | 'test' | 'rel' };

export const STAGES: Stage[] = [
  { title: 'Maintenance request submitted', sub: 'QR code · Operator · Location · Fault', role: 'Operator', tone: 'req' },
  { title: 'Supervisor reviews request', sub: 'Priority · Risk · Production impact', role: 'Supervisor', tone: 'req' },
  { title: 'Work order generated', sub: 'Technician · Schedule · Resources', role: 'Planner', tone: 'req' },
  { title: 'Maintenance work begins', sub: 'Safety checks · Isolation · Diagnosis', role: 'Technician', tone: 'work' },
  { title: 'Repair and documentation', sub: 'Labour · Parts · Root cause · Costs', role: 'Technician', tone: 'work' },
  { title: 'Functional testing', sub: 'Inspection · Verification · Evidence', role: 'Technician and QA', tone: 'test' },
  { title: 'Authorised equipment release', sub: 'Production acceptance · Quality approval', role: 'Production and QA', tone: 'rel' },
  { title: 'Close work order', sub: 'Downtime · Reliability · Asset history', role: 'Supervisor', tone: 'rel' },
];

export const PRIORITIES = ['P1 Critical', 'P2 High', 'P3 Medium', 'P4 Low'];
export const RISKS = ['High', 'Medium', 'Low'];
export const IMPACTS = ['Line stopped', 'Reduced output', 'No production impact'];
export const TECHNICIANS = ['T. Moyo (Mechanical)', 'R. Banda (Electrical)', 'S. Ncube (Instrumentation)', 'L. Dube (Mechanical)'];
export const CAUSES = ['Wear', 'Misalignment', 'Electrical fault', 'Lubrication', 'Contamination', 'Software or PLC', 'Operator error', 'Other'];
export const FAULT_TYPES = ['Mechanical', 'Electrical', 'Pneumatic', 'Sensor or control', 'Quality defect', 'Other'];
export const TEST_CHECKS = ['Visual inspection complete', 'Guards and interlocks verified', 'Trial run at line speed', 'Line clearance done'];

/** Sample labour rate used for cost totals. */
export const LABOUR_RATE = 45;

export const partsCost = (parts: Part[] | undefined) => (parts || []).reduce((s, p) => s + (Number(p.qty) || 0) * (Number(p.cost) || 0), 0);

export const repairCost = (d: StageData | undefined) =>
  d ? (Number(d.hours) || 0) * LABOUR_RATE + partsCost(d.parts as Part[]) : 0;

// ---------- Sample data ----------

const H = 3600e3;
const D = 24 * H;

type SeedSpec = {
  asset: string;
  stage: number;
  ago: number; // hours since the request was submitted
  fault: string;
  type: string;
  operator: string;
  priority?: string;
  impact?: string;
  cause?: string;
  hours?: number;
  parts?: Part[];
  downtime?: number; // hours from request to release
  status?: Status;
};

let seq = 1040;

function build(s: SeedSpec, now: number): WorkOrder {
  const a = assetById(s.asset);
  const t0 = now - s.ago * H;
  const span = s.downtime ?? Math.max(1, s.ago);
  const step = (span * H) / 6;
  const ts: Record<number, number> = {};
  for (let i = 0; i <= s.stage; i++) ts[i] = i === 0 ? t0 : i === 7 ? t0 + span + 0.5 * H : t0 + Math.min(i, 6) * step;
  const tech = TECHNICIANS[seq % TECHNICIANS.length];
  const all: Record<number, StageData> = {
    0: { operator: s.operator, location: `${a.area}, ${a.maker}`, faultType: s.type, fault: s.fault, scanned: true },
    1: { priority: s.priority || 'P2 High', risk: s.priority === 'P1 Critical' ? 'High' : 'Medium', impact: s.impact || 'Reduced output', notes: '' },
    2: { tech, when: '', resources: 'Standard tool kit, spares from store' },
    3: { ppe: true, permit: true, loto: true, lock: `L-${100 + (seq % 40)}`, diagnosis: `Confirmed: ${s.fault.toLowerCase()}.` },
    4: { hours: s.hours ?? 2, parts: s.parts || [], cause: s.cause || 'Wear', action: 'Replaced worn components and re-set to specification.' },
    5: { ...Object.fromEntries(TEST_CHECKS.map((c) => [c, true])), result: 'Pass', note: 'Ran 15 min at line speed, no rejects.' },
    6: { prod: 'K. Sibanda', qa: 'P. Chirwa', fit: true, gmp: true },
    7: { note: 'Returned to service.' },
  };
  const data: Record<number, StageData> = {};
  for (let i = 0; i <= s.stage; i++) data[i] = all[i];
  if (data[2]) data[2].when = toLocalInput(t0 + step);
  seq++;
  return {
    id: `WO-${seq}`,
    assetId: s.asset,
    stage: s.stage,
    status: s.status || (s.stage === 7 ? 'closed' : 'open'),
    ts,
    data,
    draft: {},
    log: Object.keys(ts).map((k) => ({ ts: ts[+k], text: `${STAGES[+k].title} — ${STAGES[+k].role}` })),
  };
}

export function seed(now = Date.now()): WorkOrder[] {
  seq = 1040;
  const closed: SeedSpec[] = [
    { asset: 'TF-01', stage: 7, ago: 80 * 24, downtime: 6.5, fault: 'Crimp jaws not sealing tube ends', type: 'Mechanical', operator: 'A. Phiri', cause: 'Wear', hours: 4, parts: [{ name: 'Crimp jaw set', qty: 1, cost: 320 }] },
    { asset: 'TF-01', stage: 7, ago: 41 * 24, downtime: 3.2, fault: 'Tube orientation sensor dropping tubes', type: 'Sensor or control', operator: 'A. Phiri', cause: 'Misalignment', hours: 1.5 },
    { asset: 'VF-01', stage: 7, ago: 63 * 24, downtime: 9.0, fault: 'Stopper bowl jamming', type: 'Mechanical', operator: 'N. Zulu', priority: 'P1 Critical', impact: 'Line stopped', cause: 'Contamination', hours: 5, parts: [{ name: 'Bowl track liner', qty: 1, cost: 210 }] },
    { asset: 'BF-01', stage: 7, ago: 55 * 24, downtime: 4.1, fault: 'Fill volume drifting low on head 3', type: 'Pneumatic', operator: 'G. Mutasa', cause: 'Wear', hours: 2.5, parts: [{ name: 'Piston seal kit', qty: 2, cost: 48 }] },
    { asset: 'BF-01', stage: 7, ago: 19 * 24, downtime: 2.4, fault: 'Capper torque alarm', type: 'Electrical', operator: 'G. Mutasa', cause: 'Electrical fault', hours: 1.5, parts: [{ name: 'Torque sensor', qty: 1, cost: 185 }] },
    { asset: 'BP-01', stage: 7, ago: 33 * 24, downtime: 5.0, fault: 'Carton erector missing cartons', type: 'Pneumatic', operator: 'F. Ndlovu', cause: 'Lubrication', hours: 2 },
    { asset: 'VP-01', stage: 7, ago: 27 * 24, downtime: 3.6, fault: 'Labeller skipping labels', type: 'Sensor or control', operator: 'F. Ndlovu', cause: 'Misalignment', hours: 1 },
    { asset: 'F30-01', stage: 7, ago: 12 * 24, downtime: 2.0, fault: 'Nozzle dripping after fill', type: 'Mechanical', operator: 'G. Mutasa', cause: 'Wear', hours: 1, parts: [{ name: 'Nozzle O-ring', qty: 6, cost: 4 }] },
    { asset: 'BT-01', stage: 7, ago: 46 * 24, downtime: 7.5, fault: 'Incubator temperature out of range', type: 'Electrical', operator: 'M. Gumbo', cause: 'Electrical fault', hours: 3, parts: [{ name: 'Heater controller', qty: 1, cost: 260 }] },
    { asset: 'VF-01', stage: 7, ago: 8 * 24, downtime: 5.8, fault: 'Needle alignment out of tolerance', type: 'Mechanical', operator: 'N. Zulu', priority: 'P1 Critical', impact: 'Line stopped', cause: 'Misalignment', hours: 3 },
  ];
  const open: SeedSpec[] = [
    { asset: 'BP-01', stage: 0, ago: 0.4, fault: 'Case sealer tape not cutting cleanly', type: 'Mechanical', operator: 'F. Ndlovu' },
    { asset: 'BT-01', stage: 1, ago: 2.5, fault: 'Pipetting robot axis homing error', type: 'Sensor or control', operator: 'M. Gumbo', priority: 'P3 Medium', impact: 'No production impact' },
    { asset: 'F30-01', stage: 2, ago: 5, fault: 'Conveyor belt slipping at infeed', type: 'Mechanical', operator: 'G. Mutasa', priority: 'P2 High' },
    { asset: 'TF-01', stage: 3, ago: 3, fault: 'Hot air sealing temperature unstable', type: 'Electrical', operator: 'A. Phiri', priority: 'P1 Critical', impact: 'Line stopped' },
    { asset: 'VP-01', stage: 4, ago: 7, fault: 'Vial infeed star wheel cracked', type: 'Mechanical', operator: 'F. Ndlovu', priority: 'P2 High', cause: 'Wear', hours: 3, parts: [{ name: 'Star wheel', qty: 1, cost: 410 }] },
    { asset: 'BF-01', stage: 5, ago: 9, fault: 'Filling pump leaking at seal', type: 'Mechanical', operator: 'G. Mutasa', priority: 'P2 High', cause: 'Wear', hours: 2, parts: [{ name: 'Pump mechanical seal', qty: 1, cost: 150 }] },
    { asset: 'VF-01', stage: 6, ago: 11, fault: 'Checkweigher rejecting good vials', type: 'Sensor or control', operator: 'N. Zulu', priority: 'P1 Critical', impact: 'Line stopped', cause: 'Software or PLC', hours: 2.5 },
  ];
  return [...closed.map((s) => build(s, now)), ...open.map((s) => build(s, now))];
}

// ---------- Helpers ----------

export function toLocalInput(t: number) {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const fmtDate = (t: number) =>
  new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const fmtDay = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function fmtHours(h: number) {
  if (!isFinite(h)) return '—';
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} d`;
}

export const money = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

export { H, D };

// ---------- Roles ----------

export type Role = { id: string; name: string; title: string };

/** Demo sign-in roles. A stage is "waiting on" a role when the stage's role names it. */
export const ROLES: Role[] = [
  { id: 'Operator', name: 'A. Phiri', title: 'Plant operator' },
  { id: 'Supervisor', name: 'S. Mlambo', title: 'Maintenance supervisor' },
  { id: 'Planner', name: 'C. Banda', title: 'Maintenance planner' },
  { id: 'Technician', name: 'T. Moyo', title: 'Technician' },
  { id: 'Production', name: 'K. Sibanda', title: 'Production manager' },
  { id: 'QA', name: 'P. Chirwa', title: 'Quality assurance' },
];

export const initials = (name: string) => name.split(/[\s.]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

/** The role that must act next on an open work order, or null if none. */
export const nextRole = (o: WorkOrder) => (o.status === 'open' && o.stage < 7 ? STAGES[o.stage + 1].role : null);

export const waitingOn = (o: WorkOrder, role: string) => !!nextRole(o)?.split(' and ').includes(role);
