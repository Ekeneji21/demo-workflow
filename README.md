# Maintenance workflow demo

A front-end demo of a maintenance management system for a filling and packing plant. It runs in the browser only, with a fictional company (Northvale Pharmaceuticals, Harare plant) and six months of sample history.

## Pages

| Page | What it shows |
| --- | --- |
| **Overview** | Availability, equipment down, open jobs, MTTR and SLA compliance, each compared with the previous 30 days. The eight-step workflow with every open job on its step; select a step for details. Your queue and live activity. |
| **Work orders** | Board (one column per step) or list, with tabs for open, waiting on me, critical, closed. SLA countdown on every job. |
| **Equipment** | Each asset with its QR tag, status, availability, MTBF, MTTR and history. The *Preventive maintenance* tab lists planned tasks with due dates; one click raises a work order. |
| **Spares** | Stock on hand against minimum. Parts recorded on a repair are taken from stock, and low items can be reordered; the delivery arrives after the lead time. |
| **Reports** | Six-month trends for downtime, MTTR, SLA and cost, failure causes and downtime by asset. Copy all work orders as CSV. |

**Alerts** in the top bar collect SLA risks and breaches, steps waiting on you, low stock and overdue preventive maintenance.

## The eight steps

1. Maintenance request submitted (QR code, operator, location, fault)
2. Supervisor reviews request (priority, risk, production impact)
3. Work order generated (technician, schedule, resources)
4. Maintenance work begins (safety checks, isolation, diagnosis)
5. Repair and documentation (labour, parts, root cause, costs)
6. Functional testing (inspection, verification, evidence). A failed test returns the job to repair.
7. Authorised equipment release (production acceptance, quality approval)
8. Close work order (downtime, reliability, asset history)

Each step is signed by the person who completed it, with a time stamp, and appears in the work order's audit trail.

## Simulation

On the Overview: **Play / Pause**, a speed (5 min, 20 min or 1 hour of plant time per second), and **Walk through one work order**, which runs a new breakdown through all eight steps.

## Service levels

| Priority | Respond (work starts) | Restore (released) |
| --- | --- | --- |
| P1 Critical | 30 min | 4 h |
| P2 High | 2 h | 12 h |
| P3 Medium | 8 h | 48 h |
| P4 Low | 24 h | 5 days |

## Run it

```bash
npm install
npm run dev
```

`npm run build` writes a static site to `dist/`, ready for Vercel, Netlify or any static host.

## Suggested demo script

1. Sign in as **Supervisor**. Point at the overview figures and the workflow.
2. Open **Alerts**, then the job past its SLA.
3. Press **Walk through one work order** and let it run to closure.
4. Switch role to **Operator**, go to **Equipment**, press *Scan QR · report fault* on the Vial Filler.
5. Switch to **Supervisor** and approve it; follow it through the steps, recording a part from stock.
6. Show **Spares** (stock went down), **Preventive maintenance**, and **Reports**.
