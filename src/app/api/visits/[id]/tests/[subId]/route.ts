import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { Audit, Visit } from "@/lib/db/models";
import { requireAuth, apiError, AuthError } from "@/lib/auth";

const resultSchema = z.object({
  parameterId: z.string(),
  value: z.string(),
  remarks: z.string().optional(),
});

const schema = z.object({
  action: z.enum(["draft", "verify"]),
  results: z.array(resultSchema).min(1),
});

// PATCH /api/visits/[id]/tests/[subId]  { action: "draft" | "verify" }
export async function PATCH(req: NextRequest, { params }: { params: { id: string; subId: string } }) {
  let session: Awaited<ReturnType<typeof requireAuth>>;
  try { session = await requireAuth(req, "admin", "receptionist"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }

  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION", parsed.error.issues.map((i) => i.message).join(", "));

  await connectDB();
  const visit = await Visit.findById(params.id);
  if (!visit) return apiError("NOT_FOUND", "Visit not found", 404);

  const testEntry = (visit.tests as unknown as Array<Record<string, any>>).find(
    (t) => t._id?.toString() === params.subId,
  );
  if (!testEntry) return apiError("NOT_FOUND", "Test entry not found", 404);
  if (testEntry.status === "verified") {
    return apiError("LOCKED", "Test already verified and locked", 409);
  }

  for (const r of parsed.data.results) {
    const resultEntry = (testEntry.results as Array<Record<string, any>>).find(
      (x) => x.parameterId?.toString() === r.parameterId,
    );
    if (!resultEntry) continue;
    resultEntry.value = r.value;
    if (r.remarks !== undefined) resultEntry.remarks = r.remarks;

    const rt: string = resultEntry.resultType ?? "number";
    if (rt === "number") {
      const val = parseFloat(r.value);
      if (!Number.isNaN(val) && resultEntry.refRangeLow != null && resultEntry.refRangeHigh != null) {
        if (val < resultEntry.refRangeLow) resultEntry.flag = "low";
        else if (val > resultEntry.refRangeHigh) resultEntry.flag = "high";
        else resultEntry.flag = "normal";
      } else {
        resultEntry.flag = "normal";
      }
    } else {
      // select / text: compare against normalValues (case-insensitive)
      const nv: string[] = resultEntry.normalValues ?? [];
      if (!r.value || !r.value.trim()) {
        resultEntry.flag = "normal";
      } else if (nv.length === 0) {
        resultEntry.flag = "normal";
      } else {
        const isNormal = nv.some((n: string) => n.toLowerCase() === r.value.toLowerCase().trim());
        resultEntry.flag = isNormal ? "normal" : "abnormal";
      }
    }
  }

  testEntry.enteredBy = session.username;
  testEntry.enteredAt = new Date();

  if (parsed.data.action === "verify") {
    const missing = (testEntry.results as Array<Record<string, any>>).some(
      (r) => r.resultType !== "text" && (!r.value || !r.value.trim()),
    );
    if (missing) return apiError("INCOMPLETE", "Enter all parameter values before verifying", 409);
    testEntry.status = "verified";
    testEntry.verifiedBy = session.username;
    testEntry.verifiedAt = new Date();
  } else {
    testEntry.status = "partial";
  }

  const all = visit.tests as unknown as Array<Record<string, any>>;
  const allVerified = all.every((t) => t.status === "verified");
  const anyProgress = all.some((t) => t.status === "partial" || t.status === "verified");
  visit.overallStatus = allVerified ? "verified" : anyProgress ? "partial" : "pending";

  await visit.save();
  await Audit.create({
    user: session.username,
    action: parsed.data.action === "verify" ? "VERIFY_TEST" : "SAVE_DRAFT",
    resource: "visit",
    resourceId: params.id,
    meta: { test: testEntry.testSnapshot?.name },
    ip: req.headers.get("x-forwarded-for") || "",
  });

  return NextResponse.json(visit);
}
