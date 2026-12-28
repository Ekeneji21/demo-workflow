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
