# Maintenance workflow demo

A frontend-only React demo of a complete equipment maintenance workflow for a filling and packing plant. It needs no backend: sample data is generated on first load and changes are saved in the browser's localStorage. Use **Reset demo** to start again.

## Screens

- **Welcome**: introduces the eight-step workflow and signs you in as a role (operator, supervisor, planner, technician, production or QA). Switch role or reset the demo from the user menu.
- **Overview**: KPIs (availability, equipment down, open orders, downtime, MTTR, output lost), "Needs attention" for your role, the live interactive workflow chart, open jobs by phase, downtime by asset, and the plant simulator.
- **Work orders**: Open, Waiting on me, Critical and high, Closed and All tabs, search and priority filters, and a Board or List view. Each card shows its progress through the eight steps.
- **Equipment**: asset cards with QR tags, availability, criticality, MTBF, MTTR, cost, output lost and recent history.
- **Report fault**: opens from the top bar or from an asset's QR button.

The status bar under the top bar shows equipment down, open jobs, steps waiting on you, jobs in repair and jobs awaiting release.

## The eight stages

1. **Maintenance request submitted**: QR code, operator, location, fault
2. **Supervisor reviews request**: priority, risk, production impact (approve or reject)
3. **Work order generated**: technician, schedule, resources
4. **Maintenance work begins**: safety checks, isolation (lock-out tag-out), diagnosis
5. **Repair and documentation**: labour, parts, root cause, costs
6. **Functional testing**: inspection, verification, evidence photo (a failed test returns the job to repair)
7. **Authorised equipment release**: production acceptance, quality approval
8. **Close work order**: downtime, reliability (MTBF, MTTR, availability), asset history

## Simulation

The overview's workflow chart lays out the eight steps as a live flow chart. Click a step to see who does it, its average time and the orders waiting there. From the chart you can open an order or move it to the next step (that role's entry is simulated). The slowest step is marked.

- **Plant simulator**: speeds up time (5 min, 20 min or 1 hour per second), raises random breakdowns and has each role complete its step, so orders flow through on their own. About 1 in 5 functional tests fails, sending the order back to repair.
- **Inject breakdown**: raises a fault on a chosen machine.
- **Walk through one work order**: animates a single order from request to close with its panel open, for presenting.
- **Plant floor**: live output of each machine against its sample rated output, and output lost to downtime.

## Assets

Tube Filler, Vial Filler, Bottle Filler, Bottle Packer, Vial Packer, 30ml Filler and Biotools. Each has a QR tag on the **Assets** view; "Scan QR and report a fault" opens a request with the asset and location filled in.

Areas, lines, people, costs and history are illustrative sample data. Edit `src/data.ts` to change them.

## Run it

```bash
npm install
npm run dev
```

Build a static site into `dist/` (deployable to GitHub Pages, Netlify or Vercel):

```bash
npm run build
```

## Suggested demo script

1. **Welcome**: walk through the eight steps, then sign in as the maintenance supervisor.
2. **Overview**: click through the workflow chart, then press **Walk through one work order** or start the simulator at 1 h/s.
3. **Work orders**: show the tabs, Board and List, and the step-progress bars.
4. **Equipment**: show the QR tags, availability, MTBF and history, then click **Scan QR · report fault** on the Tube Filler.
5. Submit the request. The new work order opens; take it through supervisor review, planning, safety and isolation, repair with parts, functional testing, release and close.
6. Back on **Equipment**, the Tube Filler's history, MTBF and cost have updated.
