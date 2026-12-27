import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { Doctor } from "@/lib/db/models";
import { requireAuth, apiError, AuthError } from "@/lib/auth";

const schema = z.object({
  name: z.string().optional(),
  qualification: z.string().optional(),
  phone: z.string().optional(),
  shareType: z.enum(["percent", "flat"]).optional(),
  shareValue: z.number().optional(),
  tdsPercent: z.number().optional(),
  active: z.boolean().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION", parsed.error.message);
  await connectDB();
  const doc = await Doctor.findByIdAndUpdate(params.id, parsed.data, { new: true });
  if (!doc) return apiError("NOT_FOUND", "Doctor not found", 404);
  return NextResponse.json(doc);
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  await connectDB();
  await Doctor.findByIdAndUpdate(params.id, { active: false });
  return NextResponse.json({ ok: true });
}
