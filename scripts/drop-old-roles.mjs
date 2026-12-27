// Deactivates accounts whose role is no longer in the system (technician, cashier).
// Does NOT delete them so their audit-log username strings remain meaningful.
import "dotenv/config";
import mongoose from "mongoose";

const conn = await mongoose.connect(process.env.MONGODB_URI);
const db = conn.connection.db;
const r = await db.collection("users").updateMany(
  { role: { $in: ["technician", "cashier"] } },
  { $set: { active: false } },
);
console.log("deactivated:", r.modifiedCount, "accounts with stale roles");
await mongoose.disconnect();
