// Backfills method, machine, calculated, and unit onto all existing visit result rows
// by matching parameter name against the current test master.
import "dotenv/config";
import mongoose from "mongoose";

const conn = await mongoose.connect(process.env.MONGODB_URI);
const db = conn.connection.db;

const tests = await db.collection("tests").find({}, { projection: { parameters: 1 } }).toArray();
const paramMeta = new Map();
for (const t of tests) {
  for (const p of t.parameters ?? []) {
    paramMeta.set(p.name, {
      method: p.method ?? null,
      machine: p.machine ?? null,
      calculated: p.calculated ?? false,
      unit: p.unit ?? null,
    });
  }
}

const visits = await db.collection("visits")
  .find({}, { projection: { _id: 1, "tests._id": 1, "tests.results": 1 } })
  .toArray();

const ops = [];
for (const v of visits) {
  for (const t of v.tests ?? []) {
    for (const r of t.results ?? []) {
      const meta = paramMeta.get(r.parameterName);
      if (!meta) continue;
      const setFields = {};
      if (meta.method   !== null && r.method     !== meta.method)     setFields["tests.$[t].results.$[r].method"]     = meta.method;
      if (meta.machine  !== null && r.machine    !== meta.machine)    setFields["tests.$[t].results.$[r].machine"]    = meta.machine;
      if (r.calculated  !== meta.calculated)                          setFields["tests.$[t].results.$[r].calculated"] = meta.calculated;
      if (meta.unit     !== null && (!r.unit || r.unit !== meta.unit)) setFields["tests.$[t].results.$[r].unit"]      = meta.unit;
      if (Object.keys(setFields).length === 0) continue;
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
  const r = await db.collection("visits").bulkWrite(ops, { ordered: false });
  console.log(`backfilled: ${r.modifiedCount} result rows updated (${ops.length} ops)`);
} else {
  console.log("nothing to backfill");
}
await mongoose.disconnect();
