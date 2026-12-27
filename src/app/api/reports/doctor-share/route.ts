import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { Settlement, Visit, Audit } from "@/lib/db/models";
import { requireAuth, apiError, AuthError } from "@/lib/auth";

// GET /api/reports/doctor-share?doctorId=&from=&to=
//   -> per-doctor breakdown: Gross Billed, Doctor Share, TDS, Net Payable,
//      settled amount and outstanding balance.
// GET /api/reports/doctor-share?settlements=1&doctorId=
//   -> settlement history for the tracking grid.
export async function GET(req: NextRequest) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  await connectDB();

  const { searchParams } = new URL(req.url);
  const doctorId = searchParams.get("doctorId");
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  if (searchParams.get("settlements") === "1") {
    const filter: Record<string, unknown> = {};
    if (doctorId) filter.doctorId = doctorId;
    const settlements = await Settlement.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    return NextResponse.json({ settlements });
  }

  const match: Record<string, unknown> = { "doctorSnapshot.doctorId": { $ne: null } };
  if (doctorId) match["doctorSnapshot.doctorId"] = doctorId;
  if (from || to) {
    match.createdAt = {};
    if (from) (match.createdAt as { $gte?: Date }).$gte = new Date(`${from}T00:00:00`);
    if (to) (match.createdAt as { $lte?: Date }).$lte = new Date(`${to}T23:59:59`);
  }

  const rows = await Visit.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$doctorSnapshot.doctorId",
        doctorName: { $first: "$doctorSnapshot.name" },
        qualification: { $first: "$doctorSnapshot.qualification" },
        shareType: { $first: "$doctorSnapshot.shareType" },
        shareValue: { $first: "$doctorSnapshot.shareValue" },
        tdsPercent: { $first: "$doctorSnapshot.tdsPercent" },
        grossBilled: { $sum: "$netTotal" },
        visitCount: { $sum: 1 },
      },
    },
    {
      $addFields: {
        doctorShare: {
          $cond: [
            { $eq: ["$shareType", "percent"] },
            { $multiply: ["$grossBilled", { $divide: ["$shareValue", 100] }] },
            { $multiply: ["$shareValue", "$visitCount"] },
          ],
        },
      },
    },
    {
      $addFields: {
        tdsAmount: { $multiply: ["$doctorShare", { $divide: ["$tdsPercent", 100] }] },
      },
    },
    {
      $addFields: {
        netPayable: { $subtract: ["$doctorShare", { $multiply: ["$doctorShare", { $divide: ["$tdsPercent", 100] }] }] },
        shareAmount: "$doctorShare",
      },
    },
    { $sort: { doctorName: 1 } },
  ]);

  const settlements = await Settlement.aggregate([
    { $group: { _id: "$doctorId", settledTotal: { $sum: "$netPayable" }, settlementCount: { $sum: 1 }, lastSettledAt: { $max: "$createdAt" } } },
  ]);
  const settledByDoctor = new Map(settlements.map((s) => [String(s._id), s]));

  const enriched = rows.map((r) => {
    const settled = settledByDoctor.get(String(r._id));
    const netPayable = Math.round((r.netPayable as number) * 100) / 100;
    const settledTotal = Math.round(((settled?.settledTotal as number) ?? 0) * 100) / 100;
    return {
      doctorId: r._id,
      doctorName: r.doctorName,
      qualification: r.qualification,
      shareType: r.shareType,
      shareValue: r.shareValue,
      tdsPercent: r.tdsPercent,
      visitCount: r.visitCount,
      grossBilled: r.grossBilled,
      doctorShare: Math.round((r.doctorShare as number) * 100) / 100,
      tdsAmount: Math.round((r.tdsAmount as number) * 100) / 100,
      netPayable,
      settledTotal,
      outstanding: Math.round((netPayable - settledTotal) * 100) / 100,
      settlementCount: settled?.settlementCount ?? 0,
      lastSettledAt: settled?.lastSettledAt ?? null,
    };
  });

  return NextResponse.json({ rows: enriched });
}

const settleSchema = z.object({
  doctorId: z.string().min(1),
  doctorName: z.string().min(1),
  fromDate: z.string().min(1),
  toDate: z.string().min(1),
  grossBilled: z.number().min(0),
  doctorShare: z.number().min(0),
  tdsAmount: z.number().min(0),
  netPayable: z.number().min(0),
  notes: z.string().optional(),
});

export async function POST(req: NextRequest) {
  let session: Awaited<ReturnType<typeof requireAuth>>;
  try { session = await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }

  const body = await req.json().catch(() => ({}));
  const parsed = settleSchema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION", parsed.error.issues.map((i) => i.message).join(", "));
  await connectDB();

  const settlement = await Settlement.create({
    ...parsed.data,
    fromDate: new Date(`${parsed.data.fromDate}T00:00:00`),
    toDate: new Date(`${parsed.data.toDate}T23:59:59`),
    settledBy: session.username,
  });
  await Audit.create({
    user: session.username, action: "DOCTOR_SETTLEMENT", resource: "settlement",
    resourceId: settlement._id.toString(),
    meta: { doctorId: parsed.data.doctorId, netPayable: parsed.data.netPayable },
    ip: req.headers.get("x-forwarded-for") || "",
  });
  return NextResponse.json(settlement, { status: 201 });
}
