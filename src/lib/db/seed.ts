/**
 * Idempotent seed: safe to run repeatedly. All writes are bulkWrite upserts
 * keyed on stable natural keys (username, code, name, mrn, invoiceNo), and
 * sample visits keep full snapshots so historical records stay immutable.
 *
 *   npm run seed
 */
import 'dotenv/config';
import { format } from 'date-fns';
import bcrypt from 'bcryptjs';
import { connectDB, mongoose } from './index';
import {
  Center,
  Counter,
  Doctor,
  Patient,
  Settlement,
  Test,
  User,
  Visit,
} from './models';

type AnyDoc = Record<string, unknown>;

const USERS = [
  { username: 'admin', name: 'Administrator', password: 'Admin@123', role: 'admin' },
  { username: 'receptionist', name: 'Reception Staff', password: 'Recep@123', role: 'receptionist' },
];

const CENTERS = [
  { name: 'Main Lab', address: '123 Medical Street, City', phone: '0120-4567890' },
  { name: 'Branch - North', address: '45 North Avenue, City', phone: '0120-4567891' },
];

const DOCTORS = [
  { name: 'Dr. Rajesh Kumar', qualification: 'MBBS, MD (Pathology)', phone: '9876543210', shareType: 'percent', shareValue: 30, tdsPercent: 10 },
  { name: 'Dr. Priya Sharma', qualification: 'MBBS, DGO', phone: '9876543211', shareType: 'percent', shareValue: 25, tdsPercent: 10 },
  { name: 'Dr. Anil Verma', qualification: 'MBBS, MS', phone: '9876543212', shareType: 'flat', shareValue: 50, tdsPercent: 0 },
  { name: 'Self / Walk-in', qualification: '', phone: '', shareType: 'percent', shareValue: 0, tdsPercent: 0 },
];

const TESTS = [
  {
    code: 'CBC',
    name: 'Complete Blood Count',
    category: 'Hematology',
    price: 350,
    method: 'Automated Haematology Analyzer (Impedance)',
    interpretation: 'Complete blood count screens for anaemia, infection and haematological disorders. Abnormal counts should be correlated with peripheral smear examination and clinical findings.',
    parameters: [
      { name: 'Hemoglobin',         unit: 'g/dL',   refRangeLow: 12,   refRangeHigh: 17,  method: 'Cyanmethaemoglobin' },
      { name: 'WBC Total Count',    unit: '10³/µL',  refRangeLow: 4,    refRangeHigh: 11,  method: 'Impedance' },
      { name: 'Platelets',          unit: '10³/µL',  refRangeLow: 150,  refRangeHigh: 400, method: 'Impedance' },
      { name: 'RBC Count',          unit: '10⁶/µL',  refRangeLow: 4.2,  refRangeHigh: 5.9, method: 'Impedance' },
      { name: 'Hematocrit (PCV)',   unit: '%',       refRangeLow: 36,   refRangeHigh: 52,  method: 'Calculated' },
      { name: 'MCV',                unit: 'fL',      refRangeLow: 80,   refRangeHigh: 100, method: 'Calculated' },
      { name: 'MCH',                unit: 'pg',      refRangeLow: 27,   refRangeHigh: 33,  method: 'Calculated' },
      { name: 'MCHC',               unit: 'g/dL',    refRangeLow: 32,   refRangeHigh: 36,  method: 'Calculated' },
    ],
  },
  {
    code: 'LFT',
    name: 'Liver Function Test',
    category: 'Biochemistry',
    price: 600,
    method: 'Spectrophotometry / IFCC Kinetic',
    interpretation: 'Liver function parameters reflect hepatic synthetic and excretory capacity. Deranged values warrant correlation with viral markers, imaging and clinical evaluation.',
    parameters: [
      { name: 'Serum Bilirubin (Total)',      unit: 'mg/dL',  refRangeLow: 0.3, refRangeHigh: 1.2, method: 'Diazo',                           calculated: false },
      { name: 'Serum Bilirubin (Direct)',     unit: 'mg/dL',  refRangeLow: 0.0, refRangeHigh: 0.2, method: 'Diazo',                           calculated: false },
      { name: 'Serum Bilirubin (Indirect)',   unit: 'mg/dL',  refRangeLow: 0.0, refRangeHigh: 0.8, method: 'Calculated',                      calculated: true  },
      { name: 'SGOT (AST)',                   unit: 'U/L',    refRangeLow: 10,  refRangeHigh: 40,  method: 'IFCC',                            calculated: false },
      { name: 'SGPT (ALT)',                   unit: 'U/L',    refRangeLow: 7,   refRangeHigh: 56,  method: 'IFCC',                            calculated: false },
      { name: 'SGOT/SGPT Ratio',              unit: 'Ratio',  refRangeLow: 0.7, refRangeHigh: 1.4, method: 'Calculated',                      calculated: true  },
      { name: 'Alkaline Phosphatase (ALP)',   unit: 'U/L',    refRangeLow: 44,  refRangeHigh: 147, method: 'IFCC AMP Buffer',                 calculated: false },
      { name: 'Serum Total Protein',          unit: 'g/dL',   refRangeLow: 6.6, refRangeHigh: 8.3, method: 'Biuret',                          calculated: false },
      { name: 'Serum Albumin',                unit: 'g/dL',   refRangeLow: 3.5, refRangeHigh: 5.2, method: 'Bromo Cresol Green (BCG)',         calculated: false },
      { name: 'Serum Globulin',               unit: 'g/dL',   refRangeLow: 2.0, refRangeHigh: 3.5, method: 'Calculated',                      calculated: true  },
      { name: 'Albumin/Globulin (A/G) Ratio', unit: 'Ratio',  refRangeLow: 1.2, refRangeHigh: 2.0, method: 'Calculated',                      calculated: true  },
    ],
  },
  {
    code: 'KFT',
    name: 'Kidney Function Test',
    category: 'Biochemistry',
    price: 500,
    method: 'Kinetic Jaffe / Enzymatic UV',
    interpretation: 'Renal function indices estimate glomerular filtration. Interpret alongside hydration status, medication history and serial trends.',
    parameters: [
      { name: 'Creatinine',         unit: 'mg/dL',  refRangeLow: 0.6,  refRangeHigh: 1.2,  method: 'Kinetic Jaffe' },
      { name: 'Blood Urea Nitrogen',unit: 'mg/dL',  refRangeLow: 7,    refRangeHigh: 20,   method: 'Urease UV' },
      { name: 'Uric Acid',          unit: 'mg/dL',  refRangeLow: 3.5,  refRangeHigh: 7.2,  method: 'Uricase POD' },
      { name: 'Sodium',             unit: 'mEq/L',  refRangeLow: 136,  refRangeHigh: 145,  method: 'ISE' },
      { name: 'Potassium',          unit: 'mEq/L',  refRangeLow: 3.5,  refRangeHigh: 5.1,  method: 'ISE' },
      { name: 'Chloride',           unit: 'mEq/L',  refRangeLow: 98,   refRangeHigh: 107,  method: 'ISE' },
    ],
  },
  {
    code: 'LIPID',
    name: 'Lipid Profile',
    category: 'Biochemistry',
    price: 550,
    method: 'CHOD/POD Enzymatic',
    interpretation: 'Lipid profile stratifies atherogenic cardiovascular risk; therapeutic decisions should follow recognised guidelines and overall clinical context.',
    parameters: [
      { name: 'Total Cholesterol',  unit: 'mg/dL', refRangeLow: 0,  refRangeHigh: 200, method: 'CHOD-PAP' },
      { name: 'Triglycerides',      unit: 'mg/dL', refRangeLow: 0,  refRangeHigh: 150, method: 'GPO-PAP' },
      { name: 'HDL Cholesterol',    unit: 'mg/dL', refRangeLow: 40, refRangeHigh: 60,  method: 'Direct Homogeneous' },
      { name: 'LDL Cholesterol',    unit: 'mg/dL', refRangeLow: 0,  refRangeHigh: 100, method: 'Direct Homogeneous' },
      { name: 'VLDL Cholesterol',   unit: 'mg/dL', refRangeLow: 5,  refRangeHigh: 40,  method: 'Calculated (TG÷5)' },
    ],
  },
  {
    code: 'URINE',
    name: 'Urine Routine & Microscopy',
    category: 'Microbiology',
    price: 150,
    method: 'Automated Urine Analyzer + Microscopy',
    interpretation: 'Urine routine findings support assessment of urinary tract infection, renal parenchymal disease and metabolic abnormality; correlate with urine culture where infection is suspected.',
    parameters: [
      // ── PHYSICAL EXAMINATION ──
      {
        name: 'PHYSICAL EXAMINATION', unit: '', resultType: 'text',
        refRangeText: '', method: '',
        // sub-heading row — rendered as bold section label
      },
      {
        name: 'Colour', unit: '', resultType: 'select', method: 'Visual',
        options: ['Pale Yellow', 'Yellow', 'Dark Yellow', 'Orange', 'Brown', 'Red', 'Colourless'],
        normalValues: ['Pale Yellow', 'Yellow'],
        refRangeText: 'Pale Yellow',
      },
      {
        name: 'Appearance', unit: '', resultType: 'select', method: 'Visual',
        options: ['Clear', 'Slightly Turbid', 'Turbid', 'Cloudy', 'Hazy'],
        normalValues: ['Clear'],
        refRangeText: 'Clear',
      },
      {
        name: 'Volume', unit: 'mL', resultType: 'number', method: 'Visual',
        refRangeText: 'As Collected',
      },
      // ── CHEMICAL EXAMINATION ──
      {
        name: 'CHEMICAL EXAMINATION', unit: '', resultType: 'text',
        refRangeText: '', method: '',
      },
      {
        name: 'Specific Gravity', unit: '', resultType: 'number',
        refRangeLow: 1.005, refRangeHigh: 1.030,
        method: 'Dipstick-Ion exchange', machine: 'Urine Analyzer (URI-PLUS600)',
      },
      {
        name: 'pH', unit: '', resultType: 'number',
        refRangeLow: 4.5, refRangeHigh: 8.0,
        method: 'Automated/ strip Dipstick-Double indicator',
      },
      {
        name: 'Glucose', unit: '', resultType: 'select',
        method: 'Automated/ strip Dipstick-oxidase peroxidase',
        options: ['Negative', 'Trace', '1+', '2+', '3+', '4+'],
        normalValues: ['Negative'],
        refRangeText: 'Negative',
      },
      {
        name: 'Urine Protein', unit: '', resultType: 'select',
        method: 'Automated/ strip Dipstick-Bromophenol blue',
        options: ['Negative', 'Trace', '1+', '2+', '3+', '4+'],
        normalValues: ['Negative'],
        refRangeText: 'Negative',
      },
      {
        name: 'Ketones', unit: '', resultType: 'select',
        method: 'Automated/ strip Sodium nitroprusside',
        options: ['Negative', 'Trace', '1+', '2+', '3+'],
        normalValues: ['Negative'],
        refRangeText: 'Negative',
      },
      {
        name: 'Urobilinogen', unit: '', resultType: 'select',
        method: 'Automated/ strip Dipstick-Ehrlichs Test',
        options: ['Normal', 'Increased', '2+', '4+'],
        normalValues: ['Normal'],
        refRangeText: 'Normal',
      },
      {
        name: 'Bilirubin', unit: '', resultType: 'select',
        method: 'Automated/ strip (Diazonium salt)/ Fouchets test',
        options: ['Negative', 'Trace', '1+', '2+', '3+'],
        normalValues: ['Negative'],
        refRangeText: 'Negative',
      },
      {
        name: 'Nitrite', unit: '', resultType: 'select',
        method: 'Automated/ strip Dipstick-Griess test',
        options: ['Negative', 'Positive'],
        normalValues: ['Negative'],
        refRangeText: 'Negative',
      },
      {
        name: 'Blood', unit: '', resultType: 'select',
        method: 'Automated/ strip Dipstick-Peroxidase',
        options: ['Negative', 'Trace', '1+', '2+', '3+'],
        normalValues: ['Negative'],
        refRangeText: 'Negative',
      },
      // ── MICROSCOPY ──
      {
        name: 'MICROSCOPY', unit: '', resultType: 'text',
        refRangeText: '', method: '',
      },
      {
        name: 'Pus Cells', unit: '/HPF', resultType: 'number',
        refRangeLow: 0, refRangeHigh: 5, method: 'Microscopy',
      },
      {
        name: 'RBC', unit: '/HPF', resultType: 'number',
        refRangeLow: 0, refRangeHigh: 2, method: 'Microscopy',
      },
      {
        name: 'Epithelial Cells', unit: '/HPF', resultType: 'select',
        method: 'Microscopy',
        options: ['Nil', 'Few', 'Moderate', 'Many'],
        normalValues: ['Nil', 'Few'],
        refRangeText: 'Few',
      },
      {
        name: 'Casts', unit: '/LPF', resultType: 'select',
        method: 'Microscopy',
        options: ['Nil', 'Occasional', 'Few', 'Many'],
        normalValues: ['Nil', 'Occasional'],
        refRangeText: 'Nil',
      },
      {
        name: 'Crystals', unit: '', resultType: 'select',
        method: 'Microscopy',
        options: ['Nil', 'Few', 'Moderate', 'Many'],
        normalValues: ['Nil'],
        refRangeText: 'Nil',
      },
      {
        name: 'Bacteria', unit: '', resultType: 'select',
        method: 'Microscopy',
        options: ['Nil', 'Few', 'Moderate', 'Many'],
        normalValues: ['Nil', 'Few'],
        refRangeText: 'Nil/Few',
      },
    ],
  },
];

const PATIENTS = [
  { mrn: 'MRN-0001', name: 'Aarav Mehta', age: 41, gender: 'male', dob: '1984-03-12', mobile: '9811000001', address: '12 Park Lane, City' },
  { mrn: 'MRN-0002', name: 'Sunita Rao', age: 34, gender: 'female', dob: '1991-07-25', mobile: '9811000002', address: '88 Lake View, City' },
  { mrn: 'MRN-0003', name: 'Imran Sheikh', age: 58, gender: 'male', dob: '1967-01-05', mobile: '9811000003', address: '5 Hill Road, City' },
];

function flagFor(value: string, low?: number | null, high?: number | null): string {
  const v = parseFloat(value);
  if (Number.isNaN(v) || low == null || high == null) return 'normal';
  if (v < low) return 'low';
  if (v > high) return 'high';
  return 'normal';
}

interface SeedResult { parameterId: unknown; parameterName: string; value: string; unit?: string; refRangeLow?: number; refRangeHigh?: number; refRangeText?: string; flag: string; remarks?: string }

function buildResults(testDoc: AnyDoc, values: Record<string, string>, entered: boolean): SeedResult[] {
  const params = (testDoc.parameters as AnyDoc[]) || [];
  return params.map((p) => {
    const name = p.name as string;
    const value = entered ? (values[name] ?? '') : '';
    return {
      parameterId: (p as { _id: unknown })._id,
      parameterName: name,
      value,
      unit: p.unit as string | undefined,
      refRangeLow: p.refRangeLow as number | undefined,
      refRangeHigh: p.refRangeHigh as number | undefined,
      refRangeText: p.refRangeText as string | undefined,
      flag: entered ? flagFor(value, p.refRangeLow as number | undefined, p.refRangeHigh as number | undefined) : 'normal',
      remarks: undefined,
    };
  });
}

async function seed() {
  await connectDB();

  // users (passwords hashed fresh each run; upsert keyed on username)
  const userHashes = await Promise.all(USERS.map((u) => bcrypt.hash(u.password, 10)));
  await User.bulkWrite(
    USERS.map((u, i) => ({
      updateOne: {
        filter: { username: u.username },
        update: { $set: { name: u.name, username: u.username, passwordHash: userHashes[i], role: u.role, active: true } },
        upsert: true,
      },
    })),
  );

  await Center.bulkWrite(
    CENTERS.map((c) => ({
      updateOne: { filter: { name: c.name }, update: { $set: { ...c, active: true } }, upsert: true },
    })),
  );

  await Doctor.bulkWrite(
    DOCTORS.map((d) => ({
      updateOne: { filter: { name: d.name }, update: { $set: { ...d, active: true } }, upsert: true },
    })),
  );

  await Test.bulkWrite(
    TESTS.map((t) => ({
      updateOne: { filter: { code: t.code }, update: { $set: { ...t, turnaroundHours: 24, active: true } }, upsert: true },
    })),
  );

  await Patient.bulkWrite(
    PATIENTS.map((p) => ({
      updateOne: { filter: { mrn: p.mrn }, update: { $set: { ...p, ageUnit: 'years' } }, upsert: true },
    })),
  );

  // fetch seeded masters to build immutable snapshots
  const [centers, doctors, tests, patients] = await Promise.all([
    Center.find().lean<AnyDoc[]>(),
    Doctor.find().lean<AnyDoc[]>(),
    Test.find().lean<AnyDoc[]>(),
    Patient.find().lean<AnyDoc[]>(),
  ]);
  const centerByName = new Map(centers.map((c) => [c.name as string, c]));
  const doctorByName = new Map(doctors.map((d) => [d.name as string, d]));
  const testByCode = new Map(tests.map((t) => [t.code as string, t]));
  const patientByMrn = new Map(patients.map((p) => [p.mrn as string, p]));

  const year = format(new Date(), 'yyyy');
  const day = (n: number) => ({ createdAt: new Date(Date.now() - n * 86400000), updatedAt: new Date(Date.now() - n * 86400000) });

  interface SampleVisit {
    invoiceNo: string; qrToken: string; patientMrn: string; doctorName: string; centerName: string;
    testCodes: string[]; values: Record<string, Record<string, string>>; verifiedCodes: string[];
    payments: Array<{ amount: number; mode: string; recordedBy: string }>;
    discount: number; daysAgo: number; createdBy: string;
  }

  const samples: SampleVisit[] = [
    {
      invoiceNo: `INV-${year}-0001`, qrToken: 'seed-qr-0001',
      patientMrn: 'MRN-0001', doctorName: 'Dr. Rajesh Kumar', centerName: 'Main Lab',
      testCodes: ['CBC', 'LFT'],
      values: {
        CBC: { Hemoglobin: '14.2', 'WBC Total Count': '13.5', Platelets: '255', 'RBC Count': '4.9', 'Hematocrit (PCV)': '44', MCV: '90', MCH: '30', MCHC: '34' },
        LFT: { 'Total Bilirubin': '0.8', 'Direct Bilirubin': '0.2', 'SGOT (AST)': '28', 'SGPT (ALT)': '35', 'Alkaline Phosphatase': '95', 'Total Protein': '7.1', Albumin: '4.3' },
      },
      verifiedCodes: ['CBC', 'LFT'],
      payments: [{ amount: 900, mode: 'cash', recordedBy: 'receptionist' }],
      discount: 50, daysAgo: 3, createdBy: 'receptionist',
    },
    {
      invoiceNo: `INV-${year}-0002`, qrToken: 'seed-qr-0002',
      patientMrn: 'MRN-0002', doctorName: 'Dr. Priya Sharma', centerName: 'Branch - North',
      testCodes: ['KFT', 'LIPID'],
      values: { KFT: { Creatinine: '1.8', 'Blood Urea Nitrogen': '16', 'Uric Acid': '5.4', Sodium: '140', Potassium: '4.2', Chloride: '102' } },
      verifiedCodes: ['KFT'],
      payments: [{ amount: 500, mode: 'upi', recordedBy: 'receptionist' }],
      discount: 0, daysAgo: 1, createdBy: 'receptionist',
    },
    {
      invoiceNo: `INV-${year}-0003`, qrToken: 'seed-qr-0003',
      patientMrn: 'MRN-0003', doctorName: 'Dr. Anil Verma', centerName: 'Main Lab',
      testCodes: ['CBC'],
      values: {},
      verifiedCodes: [],
      payments: [{ amount: 0, mode: 'cash', recordedBy: 'receptionist' }],
      discount: 0, daysAgo: 0, createdBy: 'receptionist',
    },
  ];

  const visitDocs = samples.map((s) => {
    const patient = patientByMrn.get(s.patientMrn)!;
    const doctor = doctorByName.get(s.doctorName)!;
    const center = centerByName.get(s.centerName)!;
    const testDocs = s.testCodes.map((c) => testByCode.get(c)!);

    const subtotal = testDocs.reduce((sum, t) => sum + (t.price as number), 0);
    const netTotal = Math.max(0, subtotal - s.discount);
    const amountPaid = s.payments.reduce((sum, p) => sum + p.amount, 0);
    const amountDue = Math.max(0, netTotal - amountPaid);
    const paymentStatus = amountDue === 0 ? 'paid' : amountPaid === 0 ? 'due' : 'partial';

    const testsEmbedded = testDocs.map((t) => {
      const verified = s.verifiedCodes.includes(t.code as string);
      const entered = verified || Object.prototype.hasOwnProperty.call(s.values, t.code as string);
      return {
        testId: t._id,
        testSnapshot: { code: t.code, name: t.name, category: t.category, price: t.price, interpretation: t.interpretation, method: t.method, parameters: t.parameters },
        results: buildResults(t, s.values[t.code as string] ?? {}, entered),
        status: verified ? 'verified' : entered ? 'partial' : 'pending',
        enteredBy: entered ? 'technician' : undefined,
        enteredAt: entered ? day(s.daysAgo).createdAt : undefined,
        verifiedBy: verified ? 'technician' : undefined,
        verifiedAt: verified ? day(s.daysAgo).createdAt : undefined,
      };
    });

    const allVerified = testsEmbedded.every((t) => t.status === 'verified');
    const anyProgress = testsEmbedded.some((t) => t.status !== 'pending');

    return {
      invoiceNo: s.invoiceNo,
      mrn: patient.mrn,
      qrToken: s.qrToken,
      patientSnapshot: {
        patientId: patient._id,
        name: patient.name, age: patient.age, ageUnit: patient.ageUnit ?? 'years',
        gender: patient.gender, dob: patient.dob, mobile: patient.mobile,
        address: patient.address, notes: patient.notes,
      },
      doctorSnapshot: {
        doctorId: doctor._id, name: doctor.name, qualification: doctor.qualification,
        shareType: doctor.shareType, shareValue: doctor.shareValue, tdsPercent: doctor.tdsPercent,
      },
      centerSnapshot: { centerId: center._id, name: center.name },
      tests: testsEmbedded,
      payments: s.payments.map((p) => ({ ...p, recordedAt: day(s.daysAgo).createdAt })),
      subtotal, discount: s.discount, netTotal, amountPaid, amountDue,
      paymentStatus,
      overallStatus: allVerified ? 'verified' : anyProgress ? 'partial' : 'pending',
      createdBy: s.createdBy,
      printCount: 0,
      ...day(s.daysAgo),
    };
  });

  await Visit.bulkWrite(
    visitDocs.map((doc) => ({
      updateOne: { filter: { invoiceNo: doc.invoiceNo }, update: { $set: doc }, upsert: true },
    })),
  );

  // one sample settlement for the fully verified visit's doctor
  const rajesh = doctorByName.get('Dr. Rajesh Kumar')!;
  await Settlement.bulkWrite([
    {
      updateOne: {
        filter: { doctorId: rajesh._id, grossBilled: 950 },
        update: {
          $set: {
            doctorId: rajesh._id,
            doctorName: rajesh.name,
            fromDate: day(30).createdAt,
            toDate: day(1).createdAt,
            grossBilled: 950,
            doctorShare: 285,
            tdsAmount: 28.5,
            netPayable: 256.5,
            settledBy: 'admin',
            notes: 'Opening seed settlement',
          },
        },
        upsert: true,
      },
    },
  ]);

  for (const [id, min] of [['inv-' + year, visitDocs.length], ['mrn', PATIENTS.length]] as Array<[string, number]>) {
    await (Counter as any).findOneAndUpdate(
      { _id: id },
      [{ $set: { seq: { $max: ["$seq", min] } } }],
      { upsert: true, new: true },
    );
  }
  await mongoose.disconnect();
  console.log('Seed complete: users, centers, doctors, tests, patients, visits (paid/partial/due), settlement.');
}

seed().catch((e) => {
  console.error(e);
  process.exit(1);
});
