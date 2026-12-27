import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Visit } from "@/lib/db/models";
import { requireAuth, apiError, AuthError } from "@/lib/auth";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try { await requireAuth(req); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  await connectDB();
  const visit = await Visit.findById(params.id).lean();
  if (!visit) return apiError("NOT_FOUND", "Visit not found", 404);
  return NextResponse.json(visit);
}
