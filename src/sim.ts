// Plant simulator: generates breakdowns and plays each role so work orders move through the eight stages on their own.
import {
  ASSETS, CAUSES, FAULT_TYPES, PRIORITIES, Part, SeedSpec, StageData, TECHNICIANS, TEST_CHECKS, WorkOrder, assetById, toLocalInput,
} from './data';

/** Deterministic 0..1 value from a string, so a work order's simulated timings don't jitter between ticks. */
export function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

const pick = <T,>(xs: T[], r = Math.random()) => xs[Math.floor(r * xs.length) % xs.length];

export const FAULTS: Record<string, [string, string, Part][]> = {
  'TF-01': [
    ['Tube orientation sensor misreading', 'Sensor or control', { name: 'Photo-eye sensor', qty: 1, cost: 140 }],
    ['Crimp jaws leaving open tube ends', 'Mechanical', { name: 'Crimp jaw set', qty: 1, cost: 320 }],
    ['Hot air sealer temperature unstable', 'Electrical', { name: 'Heater element', qty: 1, cost: 210 }],
  ],
  'VF-01': [
    ['Stopper bowl jamming', 'Mechanical', { name: 'Bowl track liner', qty: 1, cost: 210 }],
    ['Fill needle out of alignment', 'Mechanical', { name: 'Needle holder', qty: 2, cost: 65 }],
    ['Checkweigher rejecting good vials', 'Sensor or control', { name: 'Load cell', qty: 1, cost: 380 }],
  ],
  'BF-01': [
    ['Fill volume drifting low on head 2', 'Pneumatic', { name: 'Piston seal kit', qty: 2, cost: 48 }],
    ['Capper torque alarm', 'Electrical', { name: 'Torque sensor', qty: 1, cost: 185 }],
    ['Filling pump leaking at seal', 'Mechanical', { name: 'Pump mechanical seal', qty: 1, cost: 150 }],
  ],
  'BP-01': [
    ['Carton erector missing cartons', 'Pneumatic', { name: 'Suction cup set', qty: 8, cost: 6 }],
    ['Case sealer tape tearing', 'Mechanical', { name: 'Cutter blade', qty: 1, cost: 85 }],
  ],
  'VP-01': [
    ['Labeller skipping labels', 'Sensor or control', { name: 'Label gap sensor', qty: 1, cost: 120 }],
    ['Infeed star wheel cracked', 'Mechanical', { name: 'Star wheel', qty: 1, cost: 410 }],
  ],
  'F30-01': [
    ['Nozzle dripping after fill', 'Mechanical', { name: 'Nozzle O-ring', qty: 6, cost: 4 }],
    ['Infeed conveyor belt slipping', 'Mechanical', { name: 'Drive belt', qty: 1, cost: 95 }],
  ],
  'BT-01': [
    ['Incubator temperature out of range', 'Electrical', { name: 'Heater controller', qty: 1, cost: 260 }],
    ['Pipetting robot axis homing error', 'Sensor or control', { name: 'Limit switch', qty: 1, cost: 45 }],
  ],
};

const OPERATORS: Record<string, string> = {
  'TF-01': 'A. Phiri', 'VF-01': 'N. Zulu', 'BF-01': 'G. Mutasa', 'BP-01': 'F. Ndlovu', 'VP-01': 'F. Ndlovu', 'F30-01': 'G. Mutasa', 'BT-01': 'M. Gumbo',
};

/** A new fault request for a random (or given) asset, as an operator scanning the QR tag would raise it. */
export function randomRequest(assetId?: string): { assetId: string; values: StageData } {
  const a = assetId ? assetById(assetId) : pick(ASSETS);
  const [fault, type] = pick(FAULTS[a.id]);
  return {
    assetId: a.id,
    values: { operator: OPERATORS[a.id], location: `${a.area}, ${a.maker}`, faultType: type || pick(FAULT_TYPES), fault, scanned: true, sim: true },
  };
}

/** Simulated minutes each role takes to complete stage n of a work order. */
export function stageMinutes(wo: WorkOrder, n: number) {
  const r = 0.6 + hash01(`${wo.id}:${n}:${wo.log.length}`) * 0.8;
  const p1 = wo.data[1]?.priority === 'P1 Critical';
  const base: Record<number, number> = { 1: p1 ? 10 : 30, 2: p1 ? 15 : 45, 3: 35, 4: 60 * Number(wo.draft[4]?.hours || estHours(wo)), 5: 30, 6: 20, 7: 40 };
  return (base[n] ?? 30) * r;
}

const estHours = (wo: WorkOrder) => 1 + Math.round(hash01(`${wo.id}:est`) * 6) / 2;

/** The values a role enters to complete stage n. `failTest` decides the functional test outcome. */
export function autoValues(wo: WorkOrder, n: number, at: number, failTest = false): StageData {
  const a = assetById(wo.assetId);
  const r = hash01(`${wo.id}:v${n}`);
  const fault = String(wo.data[0]?.fault || '');
  switch (n) {
    case 1: {
      const priority = a.criticality === 'A' ? (r < 0.5 ? PRIORITIES[0] : PRIORITIES[1]) : a.criticality === 'B' ? PRIORITIES[r < 0.5 ? 1 : 2] : PRIORITIES[r < 0.5 ? 2 : 3];
      const impact = priority === PRIORITIES[0] ? 'Line stopped' : a.criticality === 'C' ? 'No production impact' : 'Reduced output';
      return { priority, risk: priority === PRIORITIES[0] ? 'High' : priority === PRIORITIES[3] ? 'Low' : 'Medium', impact, notes: '' };
    }
    case 2:
      return { tech: pick(TECHNICIANS, r), when: toLocalInput(at + 15 * 60e3), est: estHours(wo), resources: 'Standard tool kit, spares from store' };
    case 3:
      return { ppe: true, permit: true, loto: true, lock: `L-${100 + Math.floor(r * 80)}`, diagnosis: `Confirmed on inspection: ${fault.toLowerCase()}.` };
    case 4: {
      const part = (FAULTS[a.id].find((f) => f[0] === fault) || pick(FAULTS[a.id], r))[2];
      const prev = wo.draft[4];
      return {
        hours: Number(prev?.hours) || estHours(wo),
        cause: (prev?.cause as string) || pick(CAUSES.slice(0, 6), r),
        parts: (prev?.parts as Part[])?.length ? (prev!.parts as Part[]) : [part],
        action: prev?.action ? `${prev.action} Re-adjusted after failed test.` : `Replaced ${part.name.toLowerCase()} and set to specification.`,
      };
    }
    case 5:
      return { ...Object.fromEntries(TEST_CHECKS.map((c) => [c, true])), result: failTest ? 'Fail' : 'Pass', note: failTest ? 'Defect repeated during trial run' : 'Trial run at line speed, no rejects.' };
    case 6:
      return { prod: 'K. Sibanda', qa: 'P. Chirwa', fit: true, gmp: true };
    case 7:
      return { note: 'Returned to service. Asset history updated.' };
  }
  return {};
}

/**
 * Six months of closed breakdown history for the sample plant. Downtime per job falls over time,
 * as it would after a plant introduces a controlled workflow.
 */
export function history(): SeedSpec[] {
  const out: SeedSpec[] = [];
  const gap: Record<string, number> = { A: 16, B: 24, C: 34 };
  for (const a of ASSETS) {
    let day = 178 - Math.floor(hash01(`${a.id}:start`) * 10);
    let k = 0;
    while (day > 12) {
      const r = hash01(`${a.id}:${k}`);
      const [fault, type, part] = FAULTS[a.id][k % FAULTS[a.id].length];
      const trend = 0.75 + (day / 180) * 0.75; // older jobs took longer
      const p1 = a.criticality === 'A' && r < 0.35;
      out.push({
        asset: a.id, stage: 7, ago: day * 24 + Math.floor(r * 10), fault, type, operator: OPERATORS[a.id],
        priority: p1 ? 'P1 Critical' : a.criticality === 'C' ? 'P3 Medium' : 'P2 High',
        impact: p1 ? 'Line stopped' : a.criticality === 'C' ? 'No production impact' : 'Reduced output',
        cause: CAUSES[Math.floor(hash01(`${a.id}:c${k}`) * 6)],
        hours: 1 + Math.round(r * 6) / 2,
        parts: r < 0.75 ? [part] : [],
        downtime: Math.round((2 + r * 7) * trend * 10) / 10,
      });
      day -= Math.round(gap[a.criticality] * (day < 92 ? 1.5 : 1) * (0.6 + hash01(`${a.id}:g${k}`) * 0.8));
      k++;
    }
  }
  return out;
}
