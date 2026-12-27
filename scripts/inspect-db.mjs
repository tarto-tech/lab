import "dotenv/config";
import mongoose from "mongoose";

const conn = await mongoose.connect(process.env.MONGODB_URI);
const db = conn.connection.db;
const colls = await db.listCollections().toArray();
for (const c of colls) {
  const count = await db.collection(c.name).countDocuments();
  const idx = await db.collection(c.name).listIndexes().toArray();
  console.log(c.name, "docs:", count, "indexes:", idx.map((i) => i.name).join(", "));
}
await mongoose.disconnect();
