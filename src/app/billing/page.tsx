"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Shell from "@/components/layout/Shell";
import Modal from "@/components/ui/Modal";
import PrintInvoice from "@/components/print/PrintInvoice";
import { PaymentBadge, StatusBadge } from "@/components/ui/Badge";
import { api, inr, fmtDateTime } from "@/lib/client";
import { getTests, getDoctors, getCenters } from "@/lib/masterCache";

interface TestDoc { _id: string; code: string; name: string; category: string; price: number; parameters?: unknown[] }
interface DoctorDoc { _id: string; name: string; qualification?: string }
interface CenterDoc { _id: string; name: string }
interface Payment { amount: number; mode: string; reference?: string }
interface QueueVisit {
  _id: string; invoiceNo: string; mrn: string; createdAt: string;
  patientSnapshot: { name: string; mobile: string }; doctorSnapshot: { name: string };
  centerSnapshot: { name: string }; netTotal: number; amountPaid: number; amountDue: number;
  paymentStatus: string; overallStatus: string; tests: Array<{ testSnapshot?: { name: string; category?: string }; name?: string }>;
}
interface InvoiceVisit {
  _id: string; invoiceNo: string; mrn: string; createdAt: string; qrDataUrl?: string;
  patientSnapshot: { name: string; age: number; ageUnit: string; gender: string; mobile: string; address?: string };
  doctorSnapshot: { name: string }; centerSnapshot: { name: string };
  tests: Array<{ testSnapshot: { name: string; price: number } }>;
  subtotal: number; discount: number; netTotal: number; amountPaid: number; amountDue: number;
  paymentStatus: string; payments: Payment[];
}

const MODES = ["cash", "upi", "card", "bank", "credit"];
const emptyForm = {
  patientName: "", age: "", gender: "male", mobile: "",
  address: "", doctorId: "", centerId: "", discount: "0",
};

export default function BillingPage() {
  const [tests, setTests] = useState<TestDoc[]>([]);
  const [doctors, setDoctors] = useState<DoctorDoc[]>([]);
  const [centers, setCenters] = useState<CenterDoc[]>([]);
  const [form, setForm] = useState({ ...emptyForm });
  const [selected, setSelected] = useState<string[]>([]);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [payments, setPayments] = useState<Payment[]>([{ amount: 0, mode: "cash" }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [queue, setQueue] = useState<QueueVisit[]>([]);
  const [queueQuery, setQueueQuery] = useState("");
  const [payFilter, setPayFilter] = useState("");

  const [invoice, setInvoice] = useState<InvoiceVisit | null>(null);
  const [thermal, setThermal] = useState(false);

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const loadMasters = useCallback(async () => {
    try {
      // parallel fetch with shared 5-min cache — no DB round-trip on return visits
      const [t, d, c] = await Promise.all([getTests(), getDoctors(), getCenters()]);
      setTests(t as unknown as TestDoc[]);
      setDoctors(d as unknown as DoctorDoc[]);
      setCenters(c as unknown as CenterDoc[]);
      setForm((f) => ({
        ...f,
        doctorId: f.doctorId || (d[0] as unknown as DoctorDoc)?._id || "",
        centerId: f.centerId || (c[0] as unknown as CenterDoc)?._id || "",
      }));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const loadQueue = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (queueQuery.trim()) qs.set("q", queueQuery.trim());
      if (payFilter) qs.set("paymentStatus", payFilter);
      const data = await api<{ visits: QueueVisit[] }>(`/api/visits?${qs.toString()}`);
      setQueue(data.visits);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [queueQuery, payFilter]);

  useEffect(() => { loadMasters(); }, [loadMasters]);
  useEffect(() => { loadQueue(); }, [loadQueue]);

  const selectedTests = useMemo(
    () => tests.filter((t) => selected.includes(t._id)),
    [tests, selected],
  );
  const subtotal = selectedTests.reduce((s, t) => s + t.price, 0);
  const discount = Math.max(0, Number(form.discount) || 0);
  const netTotal = Math.max(0, subtotal - discount);
  const paidSum = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const due = Math.max(0, netTotal - paidSum);

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    if (!q) return tests;
    return tests.filter((t) =>
      [t.name, t.code, t.category].some((v) => (v || "").toLowerCase().includes(q)),
    );
  }, [tests, catalogQuery]);

  function toggleTest(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  function syncPaymentToTotal() {
    setPayments([{ ...payments[0], amount: netTotal }]);
  }

  async function saveBill(printAfter = true) {
    setError("");
    const centerId = form.centerId || centers[0]?._id || "";
    const missing: string[] = [];
    if (!form.patientName.trim()) missing.push("patient name");
    if (!form.mobile.trim()) missing.push("mobile");
    if (!form.doctorId) missing.push(doctors.length === 0 ? "referring doctor (none active — add one under Admin → Doctors)" : "referring doctor");
    if (!centerId) missing.push("collection center (none active — add one under Admin → Collection Centers)");
    if (selected.length === 0) missing.push(tests.length === 0 ? "at least one test (none active — add tests under Admin → Tests)" : "at least one test");
    if (missing.length) {
      setError("Required: " + missing.join(", "));
      return;
    }
    setSaving(true);
    try {
      const visit = await api<{ _id: string }>("/api/visits", {
        method: "POST",
        body: JSON.stringify({
          patientName: form.patientName.trim(),
          age: Number(form.age) || 0,
          ageUnit: "years",
          gender: form.gender,
          mobile: form.mobile.trim(),
          address: form.address || undefined,
          doctorId: form.doctorId,
          centerId,
          testIds: selected,
          discount,
          payments: payments
            .filter((p) => Number(p.amount) > 0)
            .concat(payments.every((p) => Number(p.amount) === 0) ? [{ amount: 0, mode: payments[0]?.mode || "cash" }] : [])
            .map((p) => ({ amount: Number(p.amount) || 0, mode: p.mode, reference: p.reference || undefined })),
        }),
      });
      await loadQueue();
      if (printAfter) {
        const inv = await api<InvoiceVisit>(`/api/visits/${visit._id}/invoice`);
        setInvoice(inv);
        setThermal(false);
      }
      setForm({ ...emptyForm, doctorId: form.doctorId, centerId: form.centerId });
      setSelected([]);
      setPayments([{ amount: 0, mode: "cash" }]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function openInvoice(id: string) {
    try {
      const inv = await api<InvoiceVisit>(`/api/visits/${id}/invoice`);
      setInvoice(inv);
      setThermal(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Shell>
      <div className="flex h-full">
        {/* master: registration + billing form */}
        <div className="w-[460px] shrink-0 border-r overflow-y-auto" style={{ borderColor: "var(--border)", background: "white" }}>
          <div className="section-header">Patient Registration & Billing</div>
          <div className="p-3 flex flex-col gap-2.5">
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3">
                <label className="erp-label">Patient Name *</label>
                <input className="erp-input" value={form.patientName} onChange={(e) => set("patientName", e.target.value)} autoFocus />
              </div>
              <div>
                <label className="erp-label">Age *</label>
                <input className="erp-input" type="number" min="0" value={form.age} onChange={(e) => set("age", e.target.value)} />
              </div>
              <div>
                <label className="erp-label">Gender *</label>
                <select className="erp-select" value={form.gender} onChange={(e) => set("gender", e.target.value)}>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="erp-label">Mobile *</label>
                <input className="erp-input" value={form.mobile} onChange={(e) => set("mobile", e.target.value)} />
              </div>
              <div className="col-span-3">
                <label className="erp-label">Referring Doctor *</label>
                <select className="erp-select" value={form.doctorId} onChange={(e) => set("doctorId", e.target.value)}>
                  <option value="">{doctors.length === 0 ? "No active doctors — add under Admin" : "Select doctor…"}</option>
                  {doctors.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                </select>
              </div>
              <div className="col-span-3">
                <label className="erp-label">Address</label>
                <input className="erp-input" value={form.address} onChange={(e) => set("address", e.target.value)} />
              </div>
            </div>

            <div className="panel">
              <div className="section-header">Test Catalog</div>
              <div className="p-2 border-b" style={{ borderColor: "var(--border-light)" }}>
                <input
                  className="erp-input"
                  placeholder="Search tests by name / code / department…"
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                />
              </div>
              <div className="overflow-y-auto" style={{ maxHeight: 220 }}>
                <table className="erp-table">
                  <tbody>
                    {filteredCatalog.map((t) => (
                      <tr
                        key={t._id}
                        className={selected.includes(t._id) ? "selected" : ""}
                        onClick={() => toggleTest(t._id)}
                        onDoubleClick={() => toggleTest(t._id)}
                        style={{ cursor: "pointer" }}
                      >
                        <td style={{ width: 28 }}><input type="checkbox" checked={selected.includes(t._id)} onChange={() => toggleTest(t._id)} /></td>
                        <td style={{ width: 56 }} className="text-slate-500">{t.code}</td>
                        <td>{t.name}</td>
                        <td className="text-slate-400">{t.category}</td>
                        <td style={{ textAlign: "right", width: 70 }}>{inr(t.price)}</td>
                      </tr>
                    ))}
                    {filteredCatalog.length === 0 && (
                      <tr><td colSpan={5} className="text-center text-slate-400" style={{ height: 44 }}>
                        {tests.length === 0 ? "No active tests — add them under Admin → Tests" : "No tests match this search"}
                      </td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="border-t p-2 grid grid-cols-4 gap-2 text-xs" style={{ borderColor: "var(--border-light)" }}>
                <div><div className="text-slate-400">Subtotal</div><div className="tabular font-semibold">{inr(subtotal)}</div></div>
                <div>
                  <div className="text-slate-400">Discount</div>
                  <input className="erp-input" type="number" min="0" value={form.discount} onChange={(e) => set("discount", e.target.value)} />
                </div>
                <div><div className="text-slate-400">Net Total</div><div className="tabular font-semibold">{inr(netTotal)}</div></div>
                <div><div className="text-slate-400">Due</div><div className="tabular font-semibold" style={{ color: due > 0 ? "#dc2626" : undefined }}>{inr(due)}</div></div>
              </div>
            </div>

            <div className="panel">
              <div className="section-header justify-between">
                <span>Payment</span>
                <button className="btn-secondary" style={{ height: 22, fontSize: 11 }} onClick={syncPaymentToTotal}>Fill full amount</button>
              </div>
              <div className="p-2 flex flex-col gap-2">
                {payments.map((p, i) => (
                  <div key={i} className="grid grid-cols-4 gap-2 items-center">
                    <select
                      className="erp-select"
                      value={p.mode}
                      onChange={(e) => setPayments((ps) => ps.map((x, xi) => (xi === i ? { ...x, mode: e.target.value } : x)))}
                    >
                      {MODES.map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}
                    </select>
                    <input
                      className="erp-input"
                      type="number" min="0"
                      value={p.amount}
                      onChange={(e) => setPayments((ps) => ps.map((x, xi) => (xi === i ? { ...x, amount: Number(e.target.value) } : x)))}
                    />
                    <input
                      className="erp-input col-span-2"
                      placeholder="Reference (optional)"
                      value={p.reference || ""}
                      onChange={(e) => setPayments((ps) => ps.map((x, xi) => (xi === i ? { ...x, reference: e.target.value } : x)))}
                    />
                  </div>
                ))}
                <div className="flex gap-2">
                  <button className="btn-secondary" onClick={() => setPayments((ps) => [...ps, { amount: 0, mode: "cash" }])}>+ Split payment</button>
                </div>
              </div>
            </div>

            {error && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5">{error}</div>}

            <div className="flex gap-2">
              <button className="btn-primary flex-1" disabled={saving} onClick={() => saveBill(true)}>
                {saving ? "Saving…" : "Save & Print Invoice"}
              </button>
              <button className="btn-secondary" disabled={saving} onClick={() => saveBill(false)}>Save only</button>
            </div>
          </div>
        </div>

        {/* detail: visit queue */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-1.5 border-b bg-white" style={{ borderColor: "var(--border-light)" }}>
            <input
              className="erp-input" style={{ width: 260 }}
              placeholder="Search queue: name / mobile / MRN / invoice…"
              value={queueQuery}
              onChange={(e) => setQueueQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") loadQueue(); }}
            />
            <select className="erp-select" style={{ width: 130 }} value={payFilter} onChange={(e) => setPayFilter(e.target.value)}>
              <option value="">All payments</option>
              <option value="paid">Paid</option>
              <option value="partial">Partial</option>
              <option value="due">Due</option>
            </select>
            <button className="btn-secondary" onClick={loadQueue}>Refresh</button>
            <div className="flex-1" />
            <span className="text-2xs text-slate-400">Double-click a row to print its invoice</span>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Time</th>
                  <th>Patient</th>
                  <th>Mobile</th>
                  <th>Doctor</th>
                  <th>Tests</th>
                  <th style={{ textAlign: "right" }}>Net</th>
                  <th style={{ textAlign: "right" }}>Paid</th>
                  <th style={{ textAlign: "right" }}>Due</th>
                  <th>Payment</th>
                  <th>Results</th>
                </tr>
              </thead>
              <tbody>
                {queue.map((v) => (
                  <tr key={v._id} className={`row-${v.paymentStatus}`} onDoubleClick={() => openInvoice(v._id)}>
                    <td className="font-semibold" style={{ maxWidth: 120 }}>{v.invoiceNo}</td>
                    <td className="text-slate-500">{fmtDateTime(v.createdAt)}</td>
                    <td>{v.patientSnapshot?.name}</td>
                    <td className="tabular text-slate-500">{v.patientSnapshot?.mobile}</td>
                    <td style={{ maxWidth: 140 }}>{v.doctorSnapshot?.name}</td>
                    <td className="text-slate-500" style={{ maxWidth: 180 }} title={(v.tests || []).map((t) => t.testSnapshot?.name || t.name).join(", ")}>
                      {(v.tests || []).map((t) => t.testSnapshot?.name || t.name).join(", ")}
                    </td>
                    <td className="tabular" style={{ textAlign: "right" }}>{inr(v.netTotal)}</td>
                    <td className="tabular" style={{ textAlign: "right" }}>{inr(v.amountPaid)}</td>
                    <td className="tabular" style={{ textAlign: "right", color: v.amountDue > 0 ? "#dc2626" : undefined }}>{inr(v.amountDue)}</td>
                    <td><PaymentBadge status={v.paymentStatus} /></td>
                    <td><StatusBadge status={v.overallStatus} /></td>
                  </tr>
                ))}
                {queue.length === 0 && (
                  <tr><td colSpan={11} className="text-center text-slate-400" style={{ height: 60 }}>No visits found</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <Modal open={!!invoice} onClose={() => setInvoice(null)} title={`Invoice ${invoice?.invoiceNo ?? ""}`} width={820}>
        {invoice && (
          <div className="flex flex-col gap-2">
            <div className="flex gap-2 no-print">
              <button className="btn-secondary" onClick={() => setThermal(false)}>A4</button>
              <button className="btn-secondary" onClick={() => setThermal(true)}>80mm Thermal</button>
              <button className="btn-primary" onClick={() => window.print()}>Print again</button>
            </div>
            <PrintInvoice
              key={invoice._id + String(thermal)}
              visit={invoice}
              format80mm={thermal}
              onClose={() => setInvoice(null)}
            />
          </div>
        )}
      </Modal>
    </Shell>
  );
}
