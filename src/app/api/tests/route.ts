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

const createSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  category: z.string().optional(),
  price: z.number().positive(),
  turnaroundHours: z.number().optional(),
  interpretation: z.string().optional(),
  method: z.string().optional(),
  parameters: z.array(paramSchema).optional(),
  active: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try { await requireAuth(req); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  await connectDB();
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  const department = (searchParams.get("department") || "").trim();

  const filter: Record<string, unknown> = { active: true };
  if (department) filter.category = department;
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ name: rx }, { code: rx }, { category: rx }];
  }

  const tests = await Test.find(filter).sort({ category: 1, name: 1 }).lean();
  return NextResponse.json(tests);
}

export async function POST(req: NextRequest) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  const body = await req.json().catch(() => ({}));
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION", parsed.error.issues.map((i) => i.message).join(", "));
  await connectDB();
  const exists = await Test.findOne({ code: parsed.data.code.toUpperCase() });
  if (exists) return apiError("DUPLICATE", "A test with this code already exists", 409);
  const test = await Test.create({ ...parsed.data, code: parsed.data.code.toUpperCase() });
  return NextResponse.json(test, { status: 201 });
}
