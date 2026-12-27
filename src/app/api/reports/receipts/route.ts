import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Visit } from "@/lib/db/models";
import { requireAuth, apiError, AuthError } from "@/lib/auth";

// GET /api/reports/receipts
//   ?from=&to=&userId=&centerId=&mode=&debtOnly=true&testId=&department=&page=
// Returns paginated visit receipts plus $facet totals (billed / collected / due)
// and collection split by payment mode.
export async function GET(req: NextRequest) {
  try { await requireAuth(req, "admin"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  await connectDB();

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const userId = searchParams.get("userId");
  const centerId = searchParams.get("centerId");
  const mode = searchParams.get("mode");
  const debtOnly = searchParams.get("debtOnly") === "true";
  const testId = searchParams.get("testId");
  const department = searchParams.get("department");
  const page = Math.max(1, parseInt(searchParams.get("page") || "1"));
  const limit = 50;

  const match: Record<string, unknown> = {};
  if (from || to) {
    match.createdAt = {};
    if (from) (match.createdAt as { $gte?: Date }).$gte = new Date(`${from}T00:00:00`);
    if (to) (match.createdAt as { $lte?: Date }).$lte = new Date(`${to}T23:59:59`);
  }
  if (userId) match.createdBy = userId;
  if (centerId) match["centerSnapshot.centerId"] = centerId;
  if (mode) match["payments.mode"] = mode;
  if (debtOnly) match.paymentStatus = { $in: ["due", "partial", "credit"] };
  if (testId) match["tests.testId"] = testId;
  if (department) match["tests.testSnapshot.category"] = department;

  const project: Record<string, unknown> = {
    invoiceNo: 1, mrn: 1, patientSnapshot: 1, doctorSnapshot: 1, centerSnapshot: 1,
    createdBy: 1, createdAt: 1, subtotal: 1, discount: 1, netTotal: 1,
    amountPaid: 1, amountDue: 1, paymentStatus: 1, overallStatus: 1, payments: 1,
    tests: { $map: { input: "$tests", as: "t", in: { name: "$$t.testSnapshot.name", category: "$$t.testSnapshot.category" } } },
  };

  const pipeline: any[] = [
    { $match: match },
    {
      $facet: {
        data: [
          { $sort: { createdAt: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $project: project },
        ],
        totals: [
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              totalBilled: { $sum: "$netTotal" },
              totalCollected: { $sum: "$amountPaid" },
              totalDue: { $sum: "$amountDue" },
              totalDiscount: { $sum: "$discount" },
            },
          },
        ],
        byMode: [
          { $unwind: "$payments" },
          ...(mode ? [{ $match: { "payments.mode": mode } }] : []),
          { $group: { _id: "$payments.mode", total: { $sum: "$payments.amount" } } },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ];

  const [result] = await Visit.aggregate(pipeline);
  return NextResponse.json({
    visits: result?.data ?? [],
    totals: result?.totals?.[0] ?? { count: 0, totalBilled: 0, totalCollected: 0, totalDue: 0, totalDiscount: 0 },
    byMode: result?.byMode ?? [],
    page,
    limit,
  });
}
