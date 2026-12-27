import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import QRCode from "qrcode";
import { connectDB } from "@/lib/db";
import { ReportLog, Visit } from "@/lib/db/models";
import { requireAuth, apiError, AuthError } from "@/lib/auth";

const schema = z.object({
  visitId: z.string().min(1),
  testIds: z.array(z.string()).optional(), // subdocument ids; omit for all verified tests
  format: z.enum(["standard", "compact", "letterhead"]).default("standard"),
  action: z.enum(["print", "download"]).default("print"),
});

// Logs the dispatch event and returns the printable payload (visit + QR data URL).
export async function POST(req: NextRequest) {
  let session: Awaited<ReturnType<typeof requireAuth>>;
  try { session = await requireAuth(req); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }

  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION", parsed.error.issues.map((i) => i.message).join(", "));
  const { visitId, testIds, format, action } = parsed.data;

  await connectDB();
  const visit = (await Visit.findById(visitId).lean()) as any;
  if (!visit) return apiError("NOT_FOUND", "Visit not found", 404);

  const selectable = (visit.tests as Array<Record<string, any>>).filter(
    (t: Record<string, any>) => t.status === "verified" && (!testIds || testIds.includes(String(t._id))),
  );
  if (selectable.length === 0) {
    return apiError("NO_VERIFIED_TESTS", "No verified tests selected for printing", 409);
  }

  const base =
    process.env.APP_BASE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "") ||
    "http://localhost:3000";
  const qrDataUrl = await QRCode.toDataURL(`${base}/r/${visit.qrToken}`);

  await Promise.all([
    ReportLog.create({
      visitId: visit._id,
      invoiceNo: visit.invoiceNo,
      username: session.username,
      action,
      format,
      testIds: selectable.map((t) => t.testId),
      ip: req.headers.get("x-forwarded-for") || "",
    }),
    Visit.updateOne({ _id: visit._id }, { $inc: { printCount: 1 } }),
  ]);

  return NextResponse.json({
    visit: {
      ...visit,
      tests: selectable,
    },
    qrDataUrl,
    loggedAction: action,
    format,
  });
}
