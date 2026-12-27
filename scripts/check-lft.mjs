import "dotenv/config";
import mongoose from "mongoose";
const conn = await mongoose.connect(process.env.MONGODB_URI);
const t = await conn.connection.db.collection("tests").findOne({ code: "LFT" });
for (const p of t.parameters) {
  console.log(`${p.calculated ? "[CALC]" : "      "} ${p.name.padEnd(38)} ${p.unit?.padEnd(8) ?? "        "} ref: ${p.refRangeLow ?? "?"}–${p.refRangeHigh ?? "?"} | ${p.method}`);
}
await mongoose.disconnect();
