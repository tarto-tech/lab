# LIMS — Diagnostic Lab Management System

Production-ready clinical lab operations system in the dense desktop-ERP style
(compact 12–13px UI, master/detail grids, sticky headers, semantic status
colors, print-clean invoices and reports). No WhatsApp integration.

## Stack

- Next.js 14 (App Router) + TypeScript + Tailwind CSS
- API Route Handlers under `src/app/api/**`
- MongoDB + Mongoose (immutable snapshots on visits, atomic `counters`,
  transactions when a replica set is available)
- Session auth via signed JWT cookie (`jose`), RBAC roles:
  `admin`, `receptionist`, `technician`, `cashier`
- Zod validation on every mutating route, audit logging, rate-limited public
  QR report lookup
- QR generation (`qrcode`) for invoice → report lookup at `/r/<qrToken>`

## Modules

| Route | Purpose | Roles |
|---|---|---|
| `/billing` | Patient registration, test catalog multi-select with live totals, partial/due payments, atomic `INV-YYYY-XXXX` numbering, printable A4/80mm invoice with QR | admin, receptionist, cashier |
| `/results` | Pending/partial/verified queue; parameter-level entry with reference ranges and abnormal flagging; Save Draft and Verify & Lock (`enteredBy`, `verifiedBy`, `verifiedAt`) | admin, technician |
| `/reports` | Visit + test checkbox grid, format switcher (Standard / Compact / Letterhead), print & PDF dispatch with `report_logs` audit | admin, technician, receptionist |
| `/finance` | Cashier receipts ledger (date/user/center/mode/debt/test filters, `$facet` totals, mode split, legend) and doctor-wise share with Gross Billed / Doctor Share / Net Payable after TDS, settlement tracking and printable statement | admin, cashier |
| `/admin` | CRUD masters: Tests (with parameter reference ranges), Doctors (share rule + TDS), Collection Centers, Staff Users | admin |
| `/r/[qrToken]` | Public QR lookup showing verified tests only, optional DOB / mobile-last-4 verification gate, printable copy | public |

## Data model (`src/lib/db/models.ts`)

Collections: `users`, `collection_centers`, `doctors`, `tests`, `patients`,
`counters`, `visits`, `doctor_share_settlements`, `report_logs`, `audit_logs`.

Visits embed immutable `patientSnapshot`, `doctorSnapshot`, per-test
`testSnapshot`, parameter `results[]` and `payments[]`, plus `qrToken`,
money fields (`subtotal`, `discount`, `netTotal`, `amountPaid`, `amountDue`)
and derived statuses (`paymentStatus`: paid/partial/due/credit;
`overallStatus`: pending/partial/verified).

## API contracts

All errors return `{ "error": { "code": "message" } }` shape:

```json
{ "error": { "code": "VALIDATION", "message": "Mobile is required" } }
```

| Method & path | Notes |
|---|---|
| `POST /api/auth/login` / `logout` / `GET /api/auth/me` | cookie session |
| `GET /api/tests?q=&department=` | catalog search (admin CRUD on `/api/tests`, `/api/tests/[id]`) |
| `GET, POST /api/visits` | queue list; atomic patient upsert + test snapshot + visit + initial payment |
| `GET /api/visits/[id]/invoice` | printable invoice payload incl. QR data URL |
| `GET /api/visits/[id]/results` | full visit for results entry |
| `PATCH /api/visits/[id]/tests/[subId]` | `{ action: "draft" \| "verify", results: [...] }` |
| `POST /api/reports/print` | logs `print`/`download` in `report_logs`, returns printable payload |
| `GET /api/reports/public/[token]` | rate-limited; verified tests only; `?dob=&mobileLast4=` gate |
| `GET /api/reports/receipts` | `?from=&to=&userId=&centerId=&mode=&debtOnly=&testId=&department=` with `$facet` totals |
| `GET, POST /api/reports/doctor-share` | `?doctorId=&from=&to=` breakdowns; `?settlements=1` history; POST records settlement |
| `/api/doctors`, `/api/centers`, `/api/users` (+`/[id]`) | master CRUD, admin-only writes |

## Local setup

```powershell
npm install
Copy-Item .env.example .env   # then edit values
npm run seed                 # idempotent: users, 2 centers, 3 doctors (+walk-in),
                             # 4 tests with parameters, 3 patients,
                             # visits across paid/partial/due, one settlement
npm run dev                  # http://localhost:3000
```

### MongoDB

- **Atlas**: paste the SRV URI into `MONGODB_URI`. Transactions just work.
- **Local replica set** (needed for transactional billing writes):
  ```powershell
  mongod --replSet rs0 --dbpath C:\data\db --bind_ip 127.0.0.1
  mongosh --eval "rs.initiate()"     # once
  # MONGODB_URI=mongodb://127.0.0.1:27017/lims?replicaSet=rs0
  ```
- **Standalone mongod**: also fine for demos — `withTxn()` detects the missing
  transaction support and performs the same writes without a session.

### Demo credentials

| Username | Password | Role |
|---|---|---|
| `admin` | `Admin@123` | admin |
| `receptionist` | `Recep@123` | receptionist |
| `technician` | `Tech@123` | technician |
| `cashier` | `Cash@123` | cashier |

Seeded QR tokens (`/r/seed-qr-0001`, `/r/seed-qr-0002`, `/r/seed-qr-0003`)
demonstrate the public portal for verified, partially verified and pending visits.

## Hosting

The production build (`npm run build`) is verified green.

**Vercel (recommended for Next.js App Router):**
1. Push this folder to a Git repo (GitHub/GitLab/Bitbucket); `.gitignore` already excludes `.env`, `.next`, `node_modules`.
2. Import the repo in Vercel and set environment variables in the dashboard:
   - `MONGODB_URI` — the Atlas SRV string including the `/lims_lms` database
   - `JWT_SECRET` — a fresh 32+ character random value
   - `NEXT_PUBLIC_BASE_URL` — the deployed URL (e.g. `https://your-lab.vercel.app`)
   - `NEXT_PUBLIC_LAB_NAME` — `Sri Siddeshwara Diagnostic`
3. Deploy. Vercel runs the API routes as serverless functions; Atlas supports the billing transactions unchanged.
4. In Atlas, Network Access must allow the host (Vercel egress IPs are dynamic, so `0.0.0.0/0` or an IP-allowlist product is typical), and rotate the database password before going public.

Invoice QR codes encode `NEXT_PUBLIC_BASE_URL/r/<qrToken>`, so that variable must be the public domain, never localhost.

**Self-hosted (VPS / Windows service):** run `npm ci`, `npm run build`, then `npm run start` (or `pm2 start npm --name lims -- run start`) with `MONGODB_URI`, `JWT_SECRET`, `NEXT_PUBLIC_BASE_URL`, and `NEXT_PUBLIC_LAB_NAME` set as real environment variables on the host.

## Printing

`@media print` rules in `src/app/globals.css` hide navigation chrome and lay out
`.print-a4` (A4) and `.print-80mm` (thermal) documents: invoice, lab report and
doctor share statement. PDF export uses the browser print dialog's
"Save as PDF" (`/reports` → Download / PDF logs a `download` event).

## Folder map

```
src/
  app/
    billing/ results/ reports/ finance/ admin/   module pages (ERP shell)
    login/  r/[token]/                           auth + public QR portal
    api/…                                        route handlers (see table)
    globals.css                                  dense ERP + print styles
  components/
    layout/Shell.tsx                             rail + topbar shell
    print/{PrintInvoice,PrintReport,PrintDoctorShare}.tsx
    ui/{Badge,Modal}.tsx
  lib/
    auth.ts                                      JWT session, RBAC, error shape
    client.ts                                    fetch/inr/date helpers
    db/index.ts                                  connection + transaction fallback
    db/models.ts                                 all Mongoose models + indexes
    db/seed.ts                                   idempotent sample data
```
