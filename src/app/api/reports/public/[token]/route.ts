import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { connectDB } from "@/lib/db";
import { ReportLog, Visit } from "@/lib/db/models";
import { apiError } from "@/lib/auth";

// Public, rate-limited QR report lookup. Only verified tests are exposed.
// Optional verification gate: ?dob=YYYY-MM-DD and/or ?mobileLast4=1234
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;
const rateLimitMap = new Map<string, { count: number; reset: number }>();

function allow(key: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || now > entry.reset) {
    rateLimitMap.set(key, { count: 1, reset: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX) return false;
  entry.count += 1;
  return true;
}

export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  const ip = req.headers.get("x-forwarded-for") || "unknown";
  if (!allow(`${ip}:${params.token}`)) {
    return apiError("RATE_LIMITED", "Too many requests, please retry in a minute", 429);
  }

  await connectDB();
  const visit = (await Visit.findOne({ qrToken: params.token }).lean()) as Record<string, any> | null;
  if (!visit) return apiError("NOT_FOUND", "Report not found", 404);

  const { searchParams } = new URL(req.url);
  const dob = searchParams.get("dob");
  const mobileLast4 = searchParams.get("mobileLast4");

  if (dob || mobileLast4) {
    if (mobileLast4 && !(visit.patientSnapshot?.mobile || "").endsWith(mobileLast4)) {
      return apiError("VERIFICATION_FAILED", "Mobile number does not match this report", 403);
    }
    if (dob && visit.patientSnapshot?.dob && dob !== visit.patientSnapshot.dob) {
      return apiError("VERIFICATION_FAILED", "Date of birth does not match this report", 403);
    }
  }

  const verifiedTests = (visit.tests || []).filter((t: any) => t.status === "verified");
  const base =
    process.env.APP_BASE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "") ||
    "http://localhost:3000";
  const qrDataUrl = await QRCode.toDataURL(`${base}/r/${visit.qrToken}`).catch(() => undefined);

  await ReportLog.create({
    visitId: visit._id,
    invoiceNo: visit.invoiceNo,
    username: "public",
    action: "public_view",
    ip,
  }).catch(() => undefined);

  return NextResponse.json({
    invoiceNo: visit.invoiceNo,
    mrn: visit.mrn,
    patient: visit.patientSnapshot,
    doctor: { name: visit.doctorSnapshot?.name },
    center: { name: visit.centerSnapshot?.name },
    tests: verifiedTests,
    reportReady: verifiedTests.length > 0,
    pendingCount: (visit.tests || []).length - verifiedTests.length,
    createdAt: visit.createdAt,
    qrDataUrl,
  });
}
