import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { Doctor } from "@/lib/db/models";
import { requireAuth, apiError, AuthError } from "@/lib/auth";

const schema = z.object({
  name: z.string().min(1),
  qualification: z.string().optional(),
  phone: z.string().optional(),
  shareType: z.enum(["percent", "flat"]).default("percent"),
  shareValue: z.number().min(0).default(0),
  tdsPercent: z.number().min(0).max(100).default(0),
  active: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try { await requireAuth(req); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  await connectDB();
  const doctors = await Doctor.find({ active: true }).sort({ name: 1 }).lean();
  return NextResponse.json(doctors);
}

export async function POST(req: NextRequest) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION", parsed.error.message);
  await connectDB();
  const doctor = await Doctor.create(parsed.data);
  return NextResponse.json(doctor, { status: 201 });
}
