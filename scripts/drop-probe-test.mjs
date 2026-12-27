// Hard-deletes throwaway verification artifacts (probe test created by smoke checks).
import "dotenv/config";
import mongoose from "mongoose";

const conn = await mongoose.connect(process.env.MONGODB_URI);
const db = conn.connection.db;
const r = await db.collection("tests").deleteMany({ code: /^ZZDEL/ });
console.log("probe tests removed:", r.deletedCount);
await mongoose.disconnect();
