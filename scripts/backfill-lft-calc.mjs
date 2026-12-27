// Backfills `method` and `calculated` flags onto existing visit result rows
// by matching parameter name against the test master.
import "dotenv/config";
import mongoose from "mongoose";

const conn = await mongoose.connect(process.env.MONGODB_URI);
const db = conn.connection.db;

const tests = await db.collection("tests").find({}, { projection: { parameters: 1 } }).toArray();
const paramMeta = new Map(); // name → { method, calculated }
for (const t of tests) {
  for (const p of t.parameters ?? []) {
    paramMeta.set(p.name, { method: p.method, calculated: p.calculated ?? false });
  }
}

const visits = await db.collection("visits").find({}, { projection: { _id: 1, "tests._id": 1, "tests.results": 1 } }).toArray();
const ops = [];
for (const v of visits) {
  for (const t of v.tests ?? []) {
    for (const r of t.results ?? []) {
      const meta = paramMeta.get(r.parameterName);
      if (!meta) continue;
      const needsMethod = meta.method && r.method !== meta.method;
      const needsCalc   = r.calculated !== meta.calculated;
      if (!needsMethod && !needsCalc) continue;
      const setFields = {};
      if (needsMethod) setFields["tests.$[t].results.$[r].method"]     = meta.method;
      if (needsCalc)   setFields["tests.$[t].results.$[r].calculated"] = meta.calculated;
      ops.push({
        updateOne: {
          filter: { _id: v._id },
          update: { $set: setFields },
          arrayFilters: [{ "t._id": t._id }, { "r.parameterName": r.parameterName }],
        },
      });
    }
  }
}

if (ops.length) {
  const r = await db.collection("visits").bulkWrite(ops);
  console.log("backfilled result rows:", r.modifiedCount, "(of", ops.length, "ops)");
} else {
  console.log("nothing to backfill");
}
await mongoose.disconnect();
