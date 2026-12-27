import "dotenv/config";
import mongoose from "mongoose";

const conn = await mongoose.connect(process.env.MONGODB_URI);
const db = conn.connection.db;
for (const name of ["tests", "doctors", "collection_centers"]) {
  const docs = await db.collection(name).find({}, { projection: { name: 1, code: 1, active: 1 } }).toArray();
  console.log(name, docs.map((d) => `${d.name}${d.code ? "/" + d.code : ""}:active=${d.active}`).join(" | "));
}
await mongoose.disconnect();
