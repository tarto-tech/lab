// Backfills visit test snapshots with interpretation/method from the test master
// so historical reports render DB-driven interpretation boxes.
import "dotenv/config";
import mongoose from "mongoose";

const conn = await mongoose.connect(process.env.MONGODB_URI);
const db = conn.connection.db;

const tests = await db.collection("tests").find({}, { projection: { code: 1, interpretation: 1, method: 1 } }).toArray();
const byId = new Map(tests.map((t) => [String(t._id), t]));

const visits = await db.collection("visits").find({}, { projection: { "tests._id": 1, "tests.testId": 1, "tests.testSnapshot": 1 } }).toArray();
const ops = [];
for (const v of visits) {
  for (const t of v.tests || []) {
    const master = byId.get(String(t.testId));
    if (!master) continue;
    const subId = String(t._id);
    if (!t.testSnapshot?.interpretation && master.interpretation) {
      ops.push({ updateOne: { filter: { _id: v._id, "tests._id": new mongoose.Types.ObjectId(subId) }, update: { $set: { "tests.$.testSnapshot.interpretation": master.interpretation } } } });
    }
    if (!t.testSnapshot?.method && master.method) {
      ops.push({ updateOne: { filter: { _id: v._id, "tests._id": new mongoose.Types.ObjectId(subId) }, update: { $set: { "tests.$.testSnapshot.method": master.method } } } });
    }
  }
}
if (ops.length) await db.collection("visits").bulkWrite(ops);
console.log("snapshot fields backfilled:", ops.length);
await mongoose.disconnect();
