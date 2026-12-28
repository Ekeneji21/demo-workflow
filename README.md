# Maintenance workflow demo

A frontend-only React demo of a complete equipment maintenance workflow for a filling and packing plant. It needs no backend: sample data is generated on first load and changes are saved in the browser's localStorage. Use **Reset demo** to start again.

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

The **Workflow** view lays out the eight stages as a live flow chart, showing each open work order in the stage it has reached and the average time each step takes. The slowest step is marked.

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

1. **Work orders**: walk the eight columns, which match the eight stages.
2. **Assets**: show the QR tags, availability, MTBF and history, then click **Scan QR and report a fault** on the Tube Filler.
3. Submit the request. The new work order opens; take it through supervisor review, planning, safety and isolation, repair with parts, functional testing, release and close.
4. Back on **Assets**, the Tube Filler's history, MTBF and cost have updated.
