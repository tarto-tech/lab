/**
 * Production wipe for the app database (lims_lms):
 *  - Deletes ALL transactional/demo data: visits, patients, settlements,
 *    report_logs, audit_logs.
 *  - Resets counters so the first live invoice is INV-<year>-0001 and MRN-0001.
 *  - Deletes demo/probe test artifacts (ZZ* codes, code "101"/TCDC probe).
 *  - Deletes stale technician/cashier user accounts (inactive legacy roles).
 *  - KEEPS: real tests (CBC, LFT, KFT, LIPID, ALB, URINE), doctors, centers,
 *    admin + receptionist users.
 * Re-run safe. Does NOT touch any other database on the cluster.
 */
import "dotenv/config";
import mongoose from "mongoose";

const conn = await mongoose.connect(process.env.MONGODB_URI);
const db = conn.connection.db;
if (conn.connection.name !== "lims_lms") {
  console.error("Refusing to purge — connected to unexpected DB:", conn.connection.name);
  process.exit(1);
}

const r1 = await db.collection("visits").deleteMany({});
const r2 = await db.collection("patients").deleteMany({});
const r3 = await db.collection("doctor_share_settlements").deleteMany({});
const r4 = await db.collection("report_logs").deleteMany({});
const r5 = await db.collection("audit_logs").deleteMany({});
console.log("deleted visits:", r1.deletedCount,
  "| patients:", r2.deletedCount,
  "| settlements:", r3.deletedCount,
  "| report_logs:", r4.deletedCount,
  "| audit_logs:", r5.deletedCount);

// counters: reset invoice + MRN sequences to 0
await db.collection("counters").deleteMany({});
const year = new Date().getFullYear();
await db.collection("counters").insertMany([
  { _id: `inv-${year}`, seq: 0 },
  { _id: "mrn", seq: 0 },
]);
console.log("counters reset: inv-" + year + "=0, mrn=0");

// remove demo/probe test artifacts
const rt = await db.collection("tests").deleteMany({
  $or: [{ code: { $regex: /^ZZ/i } }, { code: "101" }],
});
console.log("removed probe tests:", rt.deletedCount);

// ensure remaining masters are active
await db.collection("tests").updateMany({}, { $set: { active: true } });
await db.collection("doctors").updateMany({}, { $set: { active: true } });
await db.collection("collection_centers").updateMany({}, { $set: { active: true } });

// delete stale role accounts outright
const ru = await db.collection("users").deleteMany({ role: { $in: ["technician", "cashier"] } });
console.log("removed stale users:", ru.deletedCount);

console.log("\nRemaining:");
for (const c of ["visits","patients","doctor_share_settlements","report_logs","audit_logs","counters","tests","doctors","collection_centers","users"]) {
  const n = await db.collection(c).countDocuments();
  console.log(" ", c.padEnd(26), n);
}
console.log("\nTESTS kept:");
for (const t of await db.collection("tests").find({}, { projection: { code: 1, name: 1 } }).sort({ code: 1 }).toArray())
  console.log(" ", t.code.padEnd(8), t.name);
console.log("USERS kept:");
for (const u of await db.collection("users").find({}, { projection: { username: 1, role: 1 } }).toArray())
  console.log(" ", u.username.padEnd(14), u.role);

await mongoose.disconnect();
