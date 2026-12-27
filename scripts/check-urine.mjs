import "dotenv/config";
import mongoose from "mongoose";
const conn = await mongoose.connect(process.env.MONGODB_URI);
const t = await conn.connection.db.collection("tests").findOne({ code: "URINE" });
for (const p of t.parameters) {
  const rt = (p.resultType || "number").padEnd(7);
  const opts = p.options?.length ? p.options.slice(0,3).join("/") + (p.options.length > 3 ? "…" : "") : "";
  console.log(`${rt} ${p.name.padEnd(28)} ${(p.refRangeText || "num").padEnd(16)} ${opts}`);
}
await mongoose.disconnect();
