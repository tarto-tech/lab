"use client";
import { useCallback, useEffect, useState } from "react";
import Shell from "@/components/layout/Shell";
import PrintDoctorShare, { ShareRow } from "@/components/print/PrintDoctorShare";
import { PaymentBadge, StatusBadge, Legend } from "@/components/ui/Badge";
import Modal from "@/components/ui/Modal";
import { api, inr, fmtDate, fmtDateTime, daysAgoISO, todayISO } from "@/lib/client";

interface CenterDoc { _id: string; name: string }
interface DoctorDoc { _id: string; name: string }
interface TestDoc { _id: string; name: string; category?: string }
interface ReceiptVisit {
  _id: string; invoiceNo: string; mrn: string; createdAt: string; createdBy: string;
  patientSnapshot: { name: string; mobile: string };
  doctorSnapshot: { name: string };
  centerSnapshot: { name: string };
  tests: Array<{ name?: string; category?: string }>;
  netTotal: number; amountPaid: number; amountDue: number; paymentStatus: string;
  payments: Array<{ amount: number; mode: string }>;
}
interface SettlementDoc {
  _id: string; doctorName: string; fromDate: string; toDate: string;
  grossBilled: number; doctorShare: number; tdsAmount: number; netPayable: number;
  settledBy: string; notes?: string; createdAt: string;
}

const MODES = ["cash", "upi", "card", "bank", "credit"];

export default function FinancePage() {
  const [tab, setTab] = useState<"receipts" | "share">("receipts");

  // shared masters
  const [centers, setCenters] = useState<CenterDoc[]>([]);
  const [doctors, setDoctors] = useState<DoctorDoc[]>([]);
  const [tests, setTests] = useState<TestDoc[]>([]);

  // receipt filters
  const [from, setFrom] = useState(daysAgoISO(30));
  const [to, setTo] = useState(todayISO());
  const [userId, setUserId] = useState("");
  const [centerId, setCenterId] = useState("");
  const [mode, setMode] = useState("");
  const [debtOnly, setDebtOnly] = useState(false);
  const [testId, setTestId] = useState("");
  const [department, setDepartment] = useState("");

  const [visits, setVisits] = useState<ReceiptVisit[]>([]);
  const [totals, setTotals] = useState({ count: 0, totalBilled: 0, totalCollected: 0, totalDue: 0, totalDiscount: 0 });
  const [byMode, setByMode] = useState<Array<{ _id: string; total: number }>>([]);
  const [receiptsError, setReceiptsError] = useState("");

  // doctor share
  const [shareFrom, setShareFrom] = useState(daysAgoISO(30));
  const [shareTo, setShareTo] = useState(todayISO());
  const [doctorId, setDoctorId] = useState("");
  const [rows, setRows] = useState<ShareRow[]>([]);
  const [settlements, setSettlements] = useState<SettlementDoc[]>([]);
  const [shareError, setShareError] = useState("");
  const [printing, setPrinting] = useState(false);
  const [settling, setSettling] = useState<ShareRow | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [c, d, t] = await Promise.all([
          api<CenterDoc[]>("/api/centers"),
          api<DoctorDoc[]>("/api/doctors"),
          api<TestDoc[]>("/api/tests"),
        ]);
        setCenters(c); setDoctors(d); setTests(t);
      } catch {
        /* role may lack access to some masters */
      }
    })();
  }, []);

  const loadReceipts = useCallback(async () => {
    setReceiptsError("");
    try {
      const qs = new URLSearchParams({ from, to });
      if (userId) qs.set("userId", userId);
      if (centerId) qs.set("centerId", centerId);
      if (mode) qs.set("mode", mode);
      if (debtOnly) qs.set("debtOnly", "true");
      if (testId) qs.set("testId", testId);
      if (department) qs.set("department", department);
      const data = await api<{ visits: ReceiptVisit[]; totals: typeof totals; byMode: typeof byMode }>(
        `/api/reports/receipts?${qs.toString()}`,
      );
      setVisits(data.visits);
      setTotals(data.totals);
      setByMode(data.byMode);
    } catch (e) {
      setReceiptsError((e as Error).message);
    }
  }, [from, to, userId, centerId, mode, debtOnly, testId, department]);

  const loadShare = useCallback(async () => {
    setShareError("");
    try {
      const qs = new URLSearchParams({ from: shareFrom, to: shareTo });
      if (doctorId) qs.set("doctorId", doctorId);
      const [share, history] = await Promise.all([
        api<{ rows: ShareRow[] }>(`/api/reports/doctor-share?${qs.toString()}`),
        api<{ settlements: SettlementDoc[] }>(
          `/api/reports/doctor-share?settlements=1${doctorId ? `&doctorId=${doctorId}` : ""}`,
        ),
      ]);
      setRows(share.rows);
      setSettlements(history.settlements);
    } catch (e) {
      setShareError((e as Error).message);
    }
  }, [shareFrom, shareTo, doctorId]);

  useEffect(() => { if (tab === "receipts") loadReceipts(); }, [tab, loadReceipts]);
  useEffect(() => { if (tab === "share") loadShare(); }, [tab, loadShare]);

  async function settle(row: ShareRow) {
    setShareError("");
    try {
      await api("/api/reports/doctor-share", {
        method: "POST",
        body: JSON.stringify({
          doctorId: row.doctorId,
          doctorName: row.doctorName,
          fromDate: shareFrom,
          toDate: shareTo,
          grossBilled: row.grossBilled,
          doctorShare: row.doctorShare,
          tdsAmount: row.tdsAmount,
          netPayable: row.outstanding > 0 ? row.outstanding : row.netPayable,
          notes: `Period ${shareFrom} to ${shareTo}`,
        }),
      });
      setSettling(null);
      await loadShare();
    } catch (e) {
      setShareError((e as Error).message);
    }
  }

  return (
    <Shell>
      <div className="flex h-full flex-col overflow-hidden">
        <div className="flex items-center gap-1 px-3 py-1.5 border-b bg-white" style={{ borderColor: "var(--border-light)" }}>
          <button className={tab === "receipts" ? "btn-primary" : "btn-secondary"} onClick={() => setTab("receipts")}>Cashier Receipts</button>
          <button className={tab === "share" ? "btn-primary" : "btn-secondary"} onClick={() => setTab("share")}>Doctor-wise Share</button>
        </div>

        {tab === "receipts" && (
          <div className="flex-1 overflow-auto flex flex-col">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b bg-white" style={{ borderColor: "var(--border-light)" }}>
              <div>
                <label className="erp-label">From</label>
                <input type="date" className="erp-input" value={from} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div>
                <label className="erp-label">To</label>
                <input type="date" className="erp-input" value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
              <div style={{ width: 130 }}>
                <label className="erp-label">User</label>
                <input className="erp-input" placeholder="username" value={userId} onChange={(e) => setUserId(e.target.value)} />
              </div>
              <div style={{ width: 150 }}>
                <label className="erp-label">Center</label>
                <select className="erp-select" value={centerId} onChange={(e) => setCenterId(e.target.value)}>
                  <option value="">All centers</option>
                  {centers.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                </select>
              </div>
              <div style={{ width: 100 }}>
                <label className="erp-label">Mode</label>
                <select className="erp-select" value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="">All</option>
                  {MODES.map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}
                </select>
              </div>
              <div style={{ width: 170 }}>
                <label className="erp-label">Test</label>
                <select className="erp-select" value={testId} onChange={(e) => setTestId(e.target.value)}>
                  <option value="">All tests</option>
                  {tests.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                </select>
              </div>
              <div style={{ width: 150 }}>
                <label className="erp-label">Department</label>
                <input className="erp-input" placeholder="e.g. Biochemistry" value={department} onChange={(e) => setDepartment(e.target.value)} />
              </div>
              <label className="flex items-center gap-1.5 text-xs mt-4">
                <input type="checkbox" checked={debtOnly} onChange={(e) => setDebtOnly(e.target.checked)} />
                Debt / due only
              </label>
              <button className="btn-primary mt-4" onClick={loadReceipts}>Apply</button>
              <button className="btn-secondary mt-4" onClick={() => window.print()}>Print ledger</button>
            </div>

            <div className="flex items-center gap-4 px-3 py-1.5 border-b bg-white text-xs tabular" style={{ borderColor: "var(--border-light)" }}>
              <span><b>{totals.count}</b> invoices</span>
              <span>Billed <b>{inr(totals.totalBilled)}</b></span>
              <span>Collected <b style={{ color: "#166534" }}>{inr(totals.totalCollected)}</b></span>
              <span>Due <b style={{ color: "#991b1b" }}>{inr(totals.totalDue)}</b></span>
              <span>Discount <b>{inr(totals.totalDiscount)}</b></span>
              <span className="text-slate-400">|</span>
              {byMode.map((m) => (
                <span key={m._id} className="badge-pending px-1.5 py-0.5 rounded">{m._id.toUpperCase()}: {inr(m.total)}</span>
              ))}
            </div>
            <Legend />
            {receiptsError && <div className="m-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5">{receiptsError}</div>}

            <div className="flex-1 overflow-auto bg-white">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Date</th>
                    <th>Patient</th>
                    <th>Doctor</th>
                    <th>Center</th>
                    <th>Tests</th>
                    <th>Collected By</th>
                    <th>Modes</th>
                    <th style={{ textAlign: "right" }}>Net</th>
                    <th style={{ textAlign: "right" }}>Paid</th>
                    <th style={{ textAlign: "right" }}>Due</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visits.map((v) => (
                    <tr key={v._id} className={`row-${v.paymentStatus}`}>
                      <td className="font-semibold">{v.invoiceNo}</td>
                      <td className="text-slate-500">{fmtDateTime(v.createdAt)}</td>
                      <td>{v.patientSnapshot?.name}</td>
                      <td className="text-slate-500" style={{ maxWidth: 120 }}>{v.doctorSnapshot?.name}</td>
                      <td className="text-slate-500" style={{ maxWidth: 100 }}>{v.centerSnapshot?.name}</td>
                      <td className="text-slate-500" style={{ maxWidth: 200 }} title={(v.tests || []).map((t) => t.name).join(", ")}>
                        {(v.tests || []).map((t) => t.name).join(", ")}
                      </td>
                      <td className="text-slate-500">{v.createdBy}</td>
                      <td className="text-slate-500">{(v.payments || []).map((p) => `${p.mode} ${inr(p.amount)}`).join(", ")}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{inr(v.netTotal)}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{inr(v.amountPaid)}</td>
                      <td className="tabular" style={{ textAlign: "right", color: v.amountDue > 0 ? "#dc2626" : undefined }}>{inr(v.amountDue)}</td>
                      <td><PaymentBadge status={v.paymentStatus} /></td>
                    </tr>
                  ))}
                  {visits.length === 0 && <tr><td colSpan={12} className="text-center text-slate-400" style={{ height: 60 }}>No receipts in range</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "share" && (
          <div className="flex-1 overflow-auto flex flex-col">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b bg-white" style={{ borderColor: "var(--border-light)" }}>
              <div>
                <label className="erp-label">From</label>
                <input type="date" className="erp-input" value={shareFrom} onChange={(e) => setShareFrom(e.target.value)} />
              </div>
              <div>
                <label className="erp-label">To</label>
                <input type="date" className="erp-input" value={shareTo} onChange={(e) => setShareTo(e.target.value)} />
              </div>
              <div style={{ width: 200 }}>
                <label className="erp-label">Doctor</label>
                <select className="erp-select" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
                  <option value="">All doctors</option>
                  {doctors.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                </select>
              </div>
              <button className="btn-primary mt-4" onClick={loadShare}>Apply</button>
              <button className="btn-secondary mt-4" onClick={() => setPrinting(true)}>Print statement</button>
            </div>

            {shareError && <div className="m-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5">{shareError}</div>}

            <div className="flex-1 overflow-auto bg-white">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Doctor</th>
                    <th>Share Rule</th>
                    <th style={{ textAlign: "right" }}>Visits</th>
                    <th style={{ textAlign: "right" }}>Gross Billed</th>
                    <th style={{ textAlign: "right" }}>Doctor Share</th>
                    <th style={{ textAlign: "right" }}>TDS</th>
                    <th style={{ textAlign: "right" }}>Net Payable</th>
                    <th style={{ textAlign: "right" }}>Settled</th>
                    <th style={{ textAlign: "right" }}>Outstanding</th>
                    <th>Last Settlement</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.doctorId} className={r.outstanding > 0 ? "row-partial" : "row-paid"}>
                      <td className="font-semibold">{r.doctorName}</td>
                      <td className="text-slate-500">{r.shareType === "percent" ? `${r.shareValue}%` : `₹${r.shareValue}/visit`}{r.tdsPercent ? ` · TDS ${r.tdsPercent}%` : ""}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{r.visitCount}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{inr(r.grossBilled)}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{inr(r.doctorShare)}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{inr(r.tdsAmount)}</td>
                      <td className="tabular font-semibold" style={{ textAlign: "right" }}>{inr(r.netPayable)}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{inr(r.settledTotal)}</td>
                      <td className="tabular font-semibold" style={{ textAlign: "right", color: r.outstanding > 0 ? "#dc2626" : "#166534" }}>{inr(r.outstanding)}</td>
                      <td className="text-slate-500">{r.lastSettledAt ? fmtDate(r.lastSettledAt) : "—"}</td>
                      <td>
                        {r.outstanding > 0
                          ? <button className="btn-primary" style={{ height: 24 }} onClick={() => setSettling(r)}>Settle</button>
                          : <StatusBadge status="verified" />}
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && <tr><td colSpan={11} className="text-center text-slate-400" style={{ height: 60 }}>No billed visits in range</td></tr>}
                </tbody>
              </table>
            </div>

            <div className="panel m-3">
              <div className="section-header">Settlement History</div>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Doctor</th>
                    <th>Period</th>
                    <th style={{ textAlign: "right" }}>Gross</th>
                    <th style={{ textAlign: "right" }}>Share</th>
                    <th style={{ textAlign: "right" }}>TDS</th>
                    <th style={{ textAlign: "right" }}>Net Paid</th>
                    <th>By</th>
                    <th>At</th>
                  </tr>
                </thead>
                <tbody>
                  {settlements.map((s) => (
                    <tr key={s._id}>
                      <td>{s.doctorName}</td>
                      <td className="text-slate-500">{fmtDate(s.fromDate)} → {fmtDate(s.toDate)}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{inr(s.grossBilled)}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{inr(s.doctorShare)}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{inr(s.tdsAmount)}</td>
                      <td className="tabular font-semibold" style={{ textAlign: "right" }}>{inr(s.netPayable)}</td>
                      <td className="text-slate-500">{s.settledBy}</td>
                      <td className="text-slate-500">{fmtDateTime(s.createdAt)}</td>
                    </tr>
                  ))}
                  {settlements.length === 0 && <tr><td colSpan={8} className="text-center text-slate-400" style={{ height: 44 }}>No settlements recorded</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {printing && (
        <div className="fixed inset-0 z-50 overflow-auto" style={{ background: "rgba(0,0,0,0.4)" }}>
          <PrintDoctorShare rows={rows} from={shareFrom} to={shareTo} onClose={() => setPrinting(false)} />
        </div>
      )}

      <Modal open={!!settling} onClose={() => setSettling(null)} title={`Settle ${settling?.doctorName ?? ""}`} width={440}>
        {settling && (
          <div className="text-xs flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <div>Gross billed: <b>{inr(settling.grossBilled)}</b></div>
              <div>Doctor share: <b>{inr(settling.doctorShare)}</b></div>
              <div>TDS deducted: <b>{inr(settling.tdsAmount)}</b></div>
              <div>Net payable: <b>{inr(settling.netPayable)}</b></div>
              <div>Already settled: <b>{inr(settling.settledTotal)}</b></div>
              <div>Outstanding now: <b>{inr(settling.outstanding)}</b></div>
            </div>
            <div className="text-slate-500">Recording a settlement will mark {inr(settling.outstanding)} as paid for this period.</div>
            <div className="flex justify-end gap-2 mt-2">
              <button className="btn-secondary" onClick={() => setSettling(null)}>Cancel</button>
              <button className="btn-primary" onClick={() => settle(settling)}>Confirm settlement</button>
            </div>
          </div>
        )}
      </Modal>
    </Shell>
  );
}
