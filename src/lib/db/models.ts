import { mongoose } from './index';

const { Schema, model, models } = mongoose;

// ── counters: atomic sequential invoice / MRN numbering ───────────────────────
const CounterSchema = new Schema({ _id: String, seq: { type: Number, default: 0 } });
export const Counter = models.Counter || model('Counter', CounterSchema, 'counters');

export async function nextSeq(name: string, session: mongoose.ClientSession | null = null): Promise<number> {
  const doc = await Counter.findByIdAndUpdate(
    name,
    { $inc: { seq: 1 } },
    { upsert: true, new: true, session: session ?? undefined },
  );
  return doc!.seq;
}

// ── tests (catalog with parameter reference ranges) ───────────────────────────
const ParameterSchema = new Schema(
  {
    name: { type: String, required: true },
    unit: String,
    refRangeLow: Number,
    refRangeHigh: Number,
    refRangeText: String,
    method: String,
    machine: String,
    calculated: { type: Boolean, default: false },
    resultType: { type: String, enum: ['number', 'select', 'text'], default: 'number' },
    options:      [String],   // allowed values for resultType === 'select'
    normalValues: [String],   // which options are considered normal (flag logic)
  },
  { _id: true },
);

const TestSchema = new Schema(
  {
    code: { type: String, required: true, uppercase: true },
    name: { type: String, required: true },
    category: { type: String, default: 'General' }, // department
    price: { type: Number, required: true, min: 0 },
    parameters: [ParameterSchema],
    interpretation: String,
    method: String,
    turnaroundHours: { type: Number, default: 24 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
TestSchema.index({ code: 1 }, { unique: true });
TestSchema.index({ name: 1 });
TestSchema.index({ category: 1, name: 1 });
export const Test = models.Test || model('Test', TestSchema, 'tests');

// ── doctors (referral masters with share + TDS rules) ─────────────────────────
const DoctorSchema = new Schema(
  {
    name: { type: String, required: true },
    qualification: String,
    phone: String,
    shareType: { type: String, enum: ['percent', 'flat'], default: 'percent' },
    shareValue: { type: Number, default: 0, min: 0 },
    tdsPercent: { type: Number, default: 0, min: 0, max: 100 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
DoctorSchema.index({ name: 1 });
export const Doctor = models.Doctor || model('Doctor', DoctorSchema, 'doctors');

// ── collection centers ───────────────────────────────────────────────────────
const CenterSchema = new Schema(
  {
    name: { type: String, required: true },
    address: String,
    phone: String,
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
CenterSchema.index({ name: 1 });
export const Center = models.Center || model('Center', CenterSchema, 'collection_centers');

// ── staff users (RBAC) ───────────────────────────────────────────────────────
const UserSchema = new Schema(
  {
    name: { type: String, required: true },
    username: { type: String, unique: true, required: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ['admin', 'receptionist'],
      required: true,
    },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
export const User = models.User || model('User', UserSchema, 'users');

// ── patients (master record; visits keep immutable snapshots) ──────────────────
const PatientSchema = new Schema(
  {
    mrn: { type: String, required: true },
    name: { type: String, required: true },
    age: { type: Number, required: true, min: 0 },
    ageUnit: { type: String, enum: ['years', 'months', 'days'], default: 'years' },
    gender: { type: String, enum: ['male', 'female', 'other'], required: true },
    dob: String, // optional YYYY-MM-DD, used by the QR verification gate
    mobile: { type: String, required: true },
    address: String,
    notes: String,
  },
  { timestamps: true },
);
PatientSchema.index({ mrn: 1 }, { unique: true });
PatientSchema.index({ mobile: 1 });
PatientSchema.index({ name: 1 });
export const Patient = models.Patient || model('Patient', PatientSchema, 'patients');

// ── visits (core transactional document) ─────────────────────────────────────
const PaymentSchema = new Schema(
  {
    amount: { type: Number, default: 0, min: 0 },
    mode: { type: String, enum: ['cash', 'upi', 'card', 'bank', 'credit'], default: 'cash' },
    reference: String,
    recordedBy: String,
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const VisitResultSchema = new Schema(
  {
    parameterId: Schema.Types.ObjectId,
    parameterName: String,
    value: { type: String, default: '' },
    unit: String,
    refRangeLow: Number,
    refRangeHigh: Number,
    refRangeText: String,
    flag: { type: String, enum: ['normal', 'low', 'high', 'critical', 'abnormal'], default: 'normal' },
    remarks: String,
    calculated: { type: Boolean, default: false },
    method: String,
    machine: String,
    resultType: { type: String, enum: ['number', 'select', 'text'], default: 'number' },
    options:      [String],
    normalValues: [String],
  },
  { _id: true },
);

const VisitTestSchema = new Schema(
  {
    testId: Schema.Types.ObjectId,
    testSnapshot: {
      code: String,
      name: String,
      category: String,
      price: Number,
      interpretation: String,
      method: String,
      parameters: [ParameterSchema],
    },
    results: [VisitResultSchema],
    status: { type: String, enum: ['pending', 'partial', 'verified'], default: 'pending' },
    enteredBy: String,
    enteredAt: Date,
    verifiedBy: String,
    verifiedAt: Date,
  },
  { _id: true },
);

const VisitSchema = new Schema(
  {
    invoiceNo: { type: String, required: true },
    mrn: String,
    qrToken: String,

    patientSnapshot: {
      patientId: Schema.Types.ObjectId,
      name: String,
      age: Number,
      ageUnit: { type: String, enum: ['years', 'months', 'days'], default: 'years' },
      gender: { type: String, enum: ['male', 'female', 'other'] },
      dob: String,
      mobile: String,
      address: String,
      notes: String,
    },
    doctorSnapshot: {
      doctorId: Schema.Types.ObjectId,
      name: String,
      qualification: String,
      shareType: String,
      shareValue: Number,
      tdsPercent: Number,
    },
    centerSnapshot: { centerId: Schema.Types.ObjectId, name: String },

    tests: [VisitTestSchema],
    payments: [PaymentSchema],

    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    netTotal: { type: Number, default: 0 },
    amountPaid: { type: Number, default: 0 },
    amountDue: { type: Number, default: 0 },
    paymentStatus: {
      type: String,
      enum: ['paid', 'partial', 'due', 'credit'],
      default: 'due',
    },

    overallStatus: {
      type: String,
      enum: ['pending', 'partial', 'verified'],
      default: 'pending',
    },

    createdBy: String,
    printCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

VisitSchema.index({ invoiceNo: 1 }, { unique: true });
VisitSchema.index({ qrToken: 1 }, { unique: true, sparse: true });
VisitSchema.index({ mrn: 1 });
VisitSchema.index({ createdAt: -1 });
VisitSchema.index({ overallStatus: 1, createdAt: -1 });
VisitSchema.index({ paymentStatus: 1 });
VisitSchema.index({ 'doctorSnapshot.doctorId': 1, createdAt: -1 });
VisitSchema.index({ 'centerSnapshot.centerId': 1, createdAt: -1 });
VisitSchema.index({ 'tests.testId': 1 });
VisitSchema.index({ 'patientSnapshot.mobile': 1 });
VisitSchema.index({ 'patientSnapshot.name': 1 });
export const Visit = models.Visit || model('Visit', VisitSchema, 'visits');

// ── doctor share settlements ──────────────────────────────────────────────────
const SettlementSchema = new Schema(
  {
    doctorId: { type: Schema.Types.ObjectId, required: true },
    doctorName: String,
    fromDate: Date,
    toDate: Date,
    grossBilled: Number,
    doctorShare: Number,
    tdsAmount: Number,
    netPayable: Number,
    settledBy: String,
    notes: String,
  },
  { timestamps: true },
);
SettlementSchema.index({ doctorId: 1, createdAt: -1 });
export const Settlement =
  models.DoctorShareSettlement || model('DoctorShareSettlement', SettlementSchema, 'doctor_share_settlements');

// ── report dispatch audit (print / download / public QR view) ─────────────────
const ReportLogSchema = new Schema(
  {
    visitId: { type: Schema.Types.ObjectId, required: true },
    invoiceNo: String,
    username: String,
    action: { type: String, enum: ['print', 'download', 'public_view'], required: true },
    format: { type: String, enum: ['standard', 'compact', 'letterhead', 'a4', '80mm'] },
    testIds: [Schema.Types.ObjectId],
    ip: String,
  },
  { timestamps: true },
);
ReportLogSchema.index({ visitId: 1, createdAt: -1 });
ReportLogSchema.index({ action: 1, createdAt: -1 });
export const ReportLog = models.ReportLog || model('ReportLog', ReportLogSchema, 'report_logs');

// ── general audit log ────────────────────────────────────────────────────────
const AuditSchema = new Schema(
  {
    user: String,
    action: String,
    resource: String,
    resourceId: String,
    meta: Schema.Types.Mixed,
    ip: String,
  },
  { timestamps: true },
);
AuditSchema.index({ createdAt: -1 });
AuditSchema.index({ user: 1, createdAt: -1 });
export const Audit = models.Audit || model('Audit', AuditSchema, 'audit_logs');
