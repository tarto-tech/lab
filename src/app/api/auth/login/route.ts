import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { User, Audit } from "@/lib/db/models";
import { signToken, setSessionCookie, apiError } from "@/lib/auth";

const schema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION", "Username and password required");

  try {
    await connectDB();
  } catch {
    return apiError("DB_UNAVAILABLE", "Cannot reach the database. Check the MONGODB_URI environment variable.", 503);
  }

  let user;
  try {
    user = await User.findOne({ username: parsed.data.username, active: true });
  } catch {
    return apiError("DB_UNAVAILABLE", "Database query failed. Check the MONGODB_URI environment variable and Atlas credentials.", 503);
  }
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    return apiError("INVALID_CREDENTIALS", "Invalid username or password", 401);
  }

  const token = await signToken({ userId: user._id.toString(), username: user.username, name: user.name, role: user.role });
  const res = NextResponse.json({ user: { id: user._id, name: user.name, username: user.username, role: user.role } });
  setSessionCookie(res, token);

  await Audit.create({ user: user.username, action: "LOGIN", resource: "auth", ip: req.headers.get("x-forwarded-for") || "" });
  return res;
}
