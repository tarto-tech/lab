// Backfills resultType, options, normalValues onto existing visit result rows
// from the current test master, without touching other fields.
import "dotenv/config";
import mongoose from "mongoose";

const conn = await mongoose.connect(process.env.MONGODB_URI);
const db = conn.connection.db;

const tests = await db.collection("tests").find({}, { projection: { parameters: 1 } }).toArray();
const paramMeta = new Map();
for (const t of tests) {
  for (const p of t.parameters ?? []) {
    paramMeta.set(p.name, {
      resultType:   p.resultType   ?? "number",
      options:      p.options      ?? [],
      normalValues: p.normalValues ?? [],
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
      const needsRt  = r.resultType   !== meta.resultType;
      const needsOpt = !r.options     || JSON.stringify(r.options)      !== JSON.stringify(meta.options);
      const needsNv  = !r.normalValues|| JSON.stringify(r.normalValues) !== JSON.stringify(meta.normalValues);
      if (!needsRt && !needsOpt && !needsNv) continue;
      const setFields = {};
      if (needsRt)  setFields["tests.$[t].results.$[r].resultType"]   = meta.resultType;
      if (needsOpt) setFields["tests.$[t].results.$[r].options"]      = meta.options;
      if (needsNv)  setFields["tests.$[t].results.$[r].normalValues"] = meta.normalValues;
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
  const result = await db.collection("visits").bulkWrite(ops, { ordered: false });
  console.log(`backfilled: ${result.modifiedCount} result rows (${ops.length} ops)`);
} else {
  console.log("nothing to backfill");
}
await mongoose.disconnect();
