# Sri Siddeshwara Diagnostic — Live Deployment Guide

## 1. Add Your Logo

Place your logo file in the `public/` folder:

```
public/
  logo.png          ← 300×300 px, transparent background
  favicon.ico       ← 32×32 px browser tab icon
  favicon-192.png   ← 192×192 px Android / PWA icon
```

Then set in `.env` (or on your hosting platform):

```
NEXT_PUBLIC_LOGO_URL=/logo.png
```

The logo now appears in:
- App sidebar (28×28 px)
- Login screen (56×56 px)
- Printed lab reports (branded header)

If you have a vectorized `.svg` logo, use that instead — it prints crisply at any size.

---

## 2. Environment Variables Checklist

Copy `.env.example` to `.env` on the server and fill in every value:

```env
# MongoDB Atlas connection (replace with real credentials — rotate the password!)
MONGODB_URI=mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/lims_lms?retryWrites=true&w=majority

# 32+ character random secret — generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
JWT_SECRET=<your-secret>

# The public domain encoded into invoice/report QR codes.
# Private (server-side only) — do NOT use a NEXT_PUBLIC_ prefix here; Vercel flags those.
# Falls back automatically to VERCEL_URL on Vercel if unset.
APP_BASE_URL=https://yourdomain.com

# Branding
NEXT_PUBLIC_LAB_NAME=Sri Siddeshwara Diagnostic
NEXT_PUBLIC_LAB_TAGLINE=Your Health Is Our Priority
NEXT_PUBLIC_LAB_FOOTER=Opposite to Government Hospital, Konagatta, Doddaballapura Taluk - 561203 | Ph: 6361483351, 9535444390, 8660577367
NEXT_PUBLIC_LOGO_URL=/logo.png
```

**Critical before go-live:**
- Rotate the Atlas password (it was exposed in chat) — do this in Atlas → Database Access → Edit User → Autogenerate Secure Password.
- Generate a fresh `JWT_SECRET` — existing sessions will be invalidated (everyone has to log in again, which is correct after a credential rotation).

---

## 3. MongoDB Atlas Setup (Production Hardening)

1. **IP Allowlist** — Atlas → Network Access → `0.0.0.0/0` works for Vercel/unknown egress IPs; for a fixed VPS use that specific IP.
2. **Dedicated cluster** — Free M0 tier is fine for a single-lab load; upgrade to M2/M5 if you notice slow queries.
3. **Backups** — Atlas free tier has no automated backup. Enable Cloud Backup on M2+ or export nightly with `mongodump`:
   ```bash
   mongodump --uri "$MONGODB_URI" --out backup-$(date +%Y%m%d)
   ```
4. **Indexes** are already created by the Mongoose schema on first connection. Verify in Atlas → Collections → Indexes after first run.

---

## 4. Hosting Options

### Option A — Vercel (Recommended, free tier covers single-lab usage)

```bash
# 1. Push to GitHub
git init
git add .
git commit -m "initial"
gh repo create ssd-lims --private --push

# 2. Import on Vercel
# → vercel.com → New Project → Import from GitHub → ssd-lims

# 3. Set environment variables in Vercel dashboard
#    Project → Settings → Environment Variables → add each key from .env

# 4. Deploy
# Vercel auto-deploys on every git push to main
```

After deploy, set the private variable:
```
APP_BASE_URL=https://lab-sigma-woad.vercel.app
```
(QR codes on invoices then point at the live domain; redeploy to apply. If left unset, the app falls back to the Vercel-provided VERCEL_URL automatically.)

### Option B — VPS / Windows Server

```powershell
# Install Node 20 LTS, then:
npm ci
npm run seed          # first time only
npm run build
pm2 start npm --name lims -- run start -- --port 3000
pm2 save
pm2 startup           # auto-restart on reboot
```

Put Nginx or Caddy in front for HTTPS:
```nginx
server {
    listen 443 ssl;
    server_name yourdomain.com;
    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
    }
}
```

---

## 5. First-Run Checklist After Deployment

| Step | Command / Action |
|---|---|
| Seed the database | `npm run seed` (creates demo users, tests, centers, doctors) |
| Change default passwords | Admin → Users → Edit each user and set a strong password |
| Add real doctors | Admin → Doctors → + New Doctor |
| Add real tests | Admin → Tests → + New Test (or edit existing ones) |
| Test a full billing cycle | Log in as receptionist → Billing → register a patient, select a test, save → check invoice prints |
| Test result entry | Log in as receptionist → Results → enter values → Verify & Lock |
| Test report print | Reports → select verified visit → Print Preview |
| Test QR lookup | Scan the QR on a printed invoice from a phone browser |

---

## 6. Daily Lab Operations Workflow

```
MORNING
  Receptionist logs in → /billing
  Register each patient, select tests, collect payment → Print invoice with QR

THROUGHOUT THE DAY
  Technician logs in → /results
  Select visit from queue → Enter all values → "Verify & Lock"
  (LFT auto-computes 4 derived fields; Urine Routine uses dropdowns)

AFTERNOON / ON DEMAND
  Receptionist → /reports → select visit → Print Preview → Print
  Patient scans QR on invoice to view verified results on their phone

MONTH END
  Admin → /finance → Cashier Receipts (date range filter, export)
  Admin → /finance → Doctor-wise Share → Settle → Print statement
  Admin can deactivate retired tests/doctors from /admin
```

---

## 7. Keeping the System Updated

```powershell
git pull                    # get latest code changes
npm install                 # update dependencies if changed
npm run build               # rebuild production bundle
npm run seed                # safe to re-run — idempotent upserts
pm2 restart lims            # apply changes (or Vercel redeploys automatically)
```

---

## 8. Security Hardening for Live Use

- [ ] All passwords changed from the demo defaults (`Admin@123`, `Recep@123`)
- [ ] `JWT_SECRET` is at least 32 random characters, not the placeholder
- [ ] Atlas password rotated after it was exposed in development
- [ ] HTTPS enforced on the domain (Vercel does this automatically; for VPS use Caddy or Let's Encrypt)
- [ ] `.env` is in `.gitignore` (already set) — never committed to Git
- [ ] Only necessary IP ranges allowed in Atlas Network Access
- [ ] Regular MongoDB backups scheduled

---

## 9. Getting Support

The codebase is self-contained at `c:\Users\manoj_jaif3lg\projects\LMS`. All scripts are in `scripts/`:
- `npm run seed` — reset/reseed demo data
- `npx tsx scripts/check-lft.mjs` — verify LFT parameter master
- `npx tsx scripts/backfill-method-machine.mjs` — fix historical visits after master edits
- `powershell -File scripts\smoke.ps1` — end-to-end API health check
