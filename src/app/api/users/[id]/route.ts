import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/db/models";
import { requireAuth, apiError, AuthError } from "@/lib/auth";

const schema = z.object({
  name: z.string().optional(),
  password: z.string().min(6).optional(),
  role: z.enum(["admin", "receptionist"]).optional(),
  active: z.boolean().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION", parsed.error.message);
  await connectDB();
  const update: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.password) {
    update.passwordHash = await bcrypt.hash(parsed.data.password, 10);
    delete update.password;
  }
  const user = await User.findByIdAndUpdate(params.id, update, { new: true }).select("-passwordHash");
  if (!user) return apiError("NOT_FOUND", "User not found", 404);
  return NextResponse.json(user);
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  await connectDB();
  await User.findByIdAndUpdate(params.id, { active: false });
  return NextResponse.json({ ok: true });
}
