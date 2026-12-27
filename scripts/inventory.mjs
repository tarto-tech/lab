import "dotenv/config";
import mongoose from "mongoose";
const conn = await mongoose.connect(process.env.MONGODB_URI);
const db = conn.connection.db;
console.log("DB:", conn.connection.name);
for (const c of ["visits","patients","doctor_share_settlements","report_logs","audit_logs","counters","tests","doctors","collection_centers","users"]) {
  const n = await db.collection(c).countDocuments();
  console.log(c.padEnd(26), n);
}
console.log("\nTESTS:");
for (const t of await db.collection("tests").find({}, { projection: { code: 1, name: 1, active: 1 } }).toArray())
  console.log(" ", t.code.padEnd(8), t.name, t.active === false ? "(inactive)" : "");
console.log("\nDOCTORS:");
for (const d of await db.collection("doctors").find({}, { projection: { name: 1, active: 1 } }).toArray())
  console.log(" ", d.name, d.active === false ? "(inactive)" : "");
console.log("\nUSERS:");
for (const u of await db.collection("users").find({}, { projection: { username: 1, role: 1, active: 1 } }).toArray())
  console.log(" ", u.username.padEnd(14), u.role, u.active === false ? "(inactive)" : "");
await mongoose.disconnect();
