import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { randomBytes } from "crypto";
import { format } from "date-fns";
import { connectDB, withTxn } from "@/lib/db";
import { Center, Doctor, Patient, Test, Visit, Audit, nextSeq } from "@/lib/db/models";
import { requireAuth, apiError, AuthError } from "@/lib/auth";

const paymentSchema = z.object({
  amount: z.number().min(0).default(0),
  mode: z.enum(["cash", "upi", "card", "bank", "credit"]).default("cash"),
  reference: z.string().optional(),
});

const schema = z.object({
  patientName: z.string().min(1),
  age: z.number().min(0),
  ageUnit: z.enum(["years", "months", "days"]).default("years"),
  gender: z.enum(["male", "female", "other"]),
  dob: z.string().optional(),
  mobile: z.string().min(10),
  address: z.string().optional(),
  notes: z.string().optional(),
  mrn: z.string().optional(), // optional MRN lookup / reuse
  doctorId: z.string().min(1),
  centerId: z.string().min(1),
  testIds: z.array(z.string()).min(1),
  discount: z.number().min(0).default(0),
  payments: z.array(paymentSchema).default([{ amount: 0, mode: "cash" }]),
});

export async function GET(req: NextRequest) {
  try { await requireAuth(req); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }
  await connectDB();
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const paymentStatus = searchParams.get("paymentStatus");
  const q = (searchParams.get("q") || "").trim();
  const page = Math.max(1, parseInt(searchParams.get("page") || "1"));
  const limit = 50;

  const filter: Record<string, unknown> = {};
  if (status) filter.overallStatus = status;
  if (paymentStatus) filter.paymentStatus = paymentStatus;
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [
      { "patientSnapshot.name": rx },
      { "patientSnapshot.mobile": rx },
      { mrn: rx },
      { invoiceNo: rx },
    ];
  }

  const [visits, total] = await Promise.all([
    Visit.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select("-tests.results -tests.testSnapshot.parameters")
      .lean(),
    Visit.countDocuments(filter),
  ]);
  return NextResponse.json({ visits, total, page, pages: Math.ceil(total / limit) || 1 });
}

export async function POST(req: NextRequest) {
  let session: Awaited<ReturnType<typeof requireAuth>>;
  try { session = await requireAuth(req, "admin", "receptionist"); } catch (e) { if (e instanceof AuthError) return apiError(e.code, e.message, e.status); throw e; }

  const body = await req.json().catch(() => ({}));
  const parsed = schema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION", parsed.error.issues.map((i) => i.message).join(", "));
  const d = parsed.data;

  await connectDB();

  const [doctor, center, tests]: any[] = await Promise.all([
    Doctor.findById(d.doctorId).lean(),
    Center.findById(d.centerId).lean(),
    Test.find({ _id: { $in: d.testIds }, active: true }).lean(),
  ]);
  if (!doctor) return apiError("NOT_FOUND", "Doctor not found", 404);
  if (!center) return apiError("NOT_FOUND", "Collection center not found", 404);
  if (tests.length !== new Set(d.testIds).size) return apiError("NOT_FOUND", "One or more tests not found", 404);

  const subtotal = tests.reduce((s: number, t: any) => s + t.price, 0);
  const netTotal = Math.max(0, subtotal - d.discount);
  const amountPaid = d.payments.reduce((s, p) => s + p.amount, 0);
  if (amountPaid > netTotal) return apiError("VALIDATION", "Amount paid cannot exceed net total");
  const amountDue = Math.max(0, netTotal - amountPaid);
  const paymentStatus = amountDue === 0 ? "paid" : amountPaid === 0 ? "due" : "partial";

  const visit = await withTxn(async (txn) => {
    const year = format(new Date(), "yyyy");

    // atomic patient upsert: reuse by MRN (or mobile match), else create with new MRN
    let patient: any = d.mrn
      ? await Patient.findOne({ mrn: d.mrn }).session(txn ?? null)
      : await Patient.findOne({ mobile: d.mobile }).session(txn ?? null);

    if (patient) {
      patient = await Patient.findByIdAndUpdate(
        patient._id,
        {
          $set: {
            name: d.patientName, age: d.age, ageUnit: d.ageUnit, gender: d.gender,
            dob: d.dob ?? patient.dob, mobile: d.mobile,
            address: d.address ?? patient.address, notes: d.notes ?? patient.notes,
          },
        },
        { new: true, session: txn ?? undefined },
      );
    } else {
      const mrnSeq = await nextSeq("mrn", txn);
      const mrn = d.mrn || `MRN-${String(mrnSeq).padStart(4, "0")}`;
      [patient] = await Patient.create(
        [{
          mrn,
          name: d.patientName, age: d.age, ageUnit: d.ageUnit, gender: d.gender,
          dob: d.dob, mobile: d.mobile, address: d.address, notes: d.notes,
        }],
        { session: txn ?? undefined },
      );
    }

    const seq = await nextSeq(`inv-${year}`, txn);
    const invoiceNo = `INV-${year}-${String(seq).padStart(4, "0")}`;
    const qrToken = randomBytes(16).toString("hex");

    const [visitDoc] = await Visit.create(
      [{
        invoiceNo,
        mrn: patient!.mrn,
        qrToken,
        patientSnapshot: {
          patientId: patient!._id,
          name: d.patientName, age: d.age, ageUnit: d.ageUnit, gender: d.gender,
          dob: d.dob, mobile: d.mobile, address: d.address, notes: d.notes,
        },
        doctorSnapshot: {
          doctorId: doctor._id, name: doctor.name, qualification: doctor.qualification,
          shareType: doctor.shareType, shareValue: doctor.shareValue, tdsPercent: doctor.tdsPercent,
        },
        centerSnapshot: { centerId: center._id, name: center.name },
        tests: tests.map((t: any) => ({
          testId: t._id,
          testSnapshot: {
            code: t.code, name: t.name, category: t.category, price: t.price,
            interpretation: t.interpretation, method: t.method, parameters: t.parameters,
          },
          results: (t.parameters || []).map((p: any) => ({
            parameterId: p._id,
            parameterName: p.name,
            unit: p.unit,
            refRangeLow: p.refRangeLow,
            refRangeHigh: p.refRangeHigh,
            refRangeText: p.refRangeText,
            method: p.method,
            machine: p.machine,
            calculated: p.calculated ?? false,
            resultType: p.resultType ?? 'number',
            options: p.options ?? [],
            normalValues: p.normalValues ?? [],
            value: "",
            flag: "normal",
          })),
          status: "pending",
        })),
        payments: d.payments.map((p) => ({ ...p, recordedBy: session.username })),
        subtotal,
        discount: d.discount,
        netTotal,
        amountPaid,
        amountDue,
        paymentStatus,
        overallStatus: "pending",
        createdBy: session.username,
        printCount: 0,
      }],
      { session: txn ?? undefined },
    );
    return visitDoc;
  });

  await Audit.create({
    user: session.username, action: "CREATE_VISIT", resource: "visit",
    resourceId: visit._id.toString(), meta: { invoiceNo: visit.invoiceNo, netTotal, paymentStatus },
    ip: req.headers.get("x-forwarded-for") || "",
  });

  return NextResponse.json(visit, { status: 201 });
}
