import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { Center } from "@/lib/db/models";
import { requireAuth, apiError, AuthError } from "@/lib/auth";

const schema = z.object({ name: z.string().optional(), address: z.string().optional(), phone: z.string().optional(), active: z.boolean().optional() });

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION", parsed.error.message);
  await connectDB();
  const center = await Center.findByIdAndUpdate(params.id, parsed.data, { new: true });
  if (!center) return apiError("NOT_FOUND", "Center not found", 404);
  return NextResponse.json(center);
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  await connectDB();
  await Center.findByIdAndUpdate(params.id, { active: false });
  return NextResponse.json({ ok: true });
}
