import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { Test } from "@/lib/db/models";
import { requireAuth, apiError, AuthError } from "@/lib/auth";

const paramSchema = z.object({
  name: z.string().min(1),
  unit: z.string().optional().nullable(),
  refRangeLow: z.number().optional().nullable(),
  refRangeHigh: z.number().optional().nullable(),
  refRangeText: z.string().optional().nullable(),
  method: z.string().optional().nullable(),
  machine: z.string().optional().nullable(),
  resultType: z.enum(["number", "select", "text"]).optional(),
  options: z.array(z.string()).optional(),
  normalValues: z.array(z.string()).optional(),
  calculated: z.boolean().optional(),
});

const schema = z.object({
  code: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  category: z.string().optional(),
  price: z.number().positive().optional(),
  parameters: z.array(paramSchema).optional(),
  turnaroundHours: z.number().optional(),
  interpretation: z.string().optional(),
  method: z.string().optional(),
  active: z.boolean().optional(),
});

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try { await requireAuth(req); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  await connectDB();
  const test = await Test.findById(params.id).lean();
  if (!test) return apiError("NOT_FOUND", "Test not found", 404);
  return NextResponse.json(test);
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION", parsed.error.issues.map((i) => i.message).join(", "));
  await connectDB();
  const data = { ...parsed.data } as Record<string, unknown>;
  if (typeof data.code === "string") data.code = (data.code as string).toUpperCase();
  const test = await Test.findByIdAndUpdate(params.id, { $set: data }, { new: true });
  if (!test) return apiError("NOT_FOUND", "Test not found", 404);
  return NextResponse.json(test);
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  await connectDB();

  const body = await req.json().catch(() => ({}));
  const permanent = body?.permanent === true;

  if (permanent) {
    // Hard delete — safe because visit documents carry immutable testSnapshot
    // copies of every parameter at billing time, so historical reports are unaffected.
    const result = await Test.findByIdAndDelete(params.id);
    if (!result) return apiError("NOT_FOUND", "Test not found", 404);
    return NextResponse.json({ ok: true, deleted: true });
  }

  // Soft delete (default — keeps the record, hides from billing dropdowns)
  const test = await Test.findByIdAndUpdate(params.id, { active: false }, { new: true });
  if (!test) return apiError("NOT_FOUND", "Test not found", 404);
  return NextResponse.json({ ok: true, deleted: false });
}
