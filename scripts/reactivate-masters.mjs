// Reverses soft-deactivation of master data (Admin "Deactivate" sets active:false).
import "dotenv/config";
import mongoose from "mongoose";

const conn = await mongoose.connect(process.env.MONGODB_URI);
const db = conn.connection.db;
for (const name of ["tests", "doctors", "collection_centers"]) {
  const r = await db.collection(name).updateMany({ active: { $ne: true } }, { $set: { active: true } });
  console.log(name, "reactivated:", r.modifiedCount, "of", r.matchedCount);
}
await mongoose.disconnect();
