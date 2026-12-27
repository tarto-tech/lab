"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Shell from "@/components/layout/Shell";
import PrintReport from "@/components/print/PrintReport";
import { StatusBadge, PaymentBadge } from "@/components/ui/Badge";
import { api, fmtDateTime } from "@/lib/client";

// Lightweight summary row — no test results or interpretations
interface QueueVisit {
  _id: string; invoiceNo: string; mrn: string; createdAt: string;
  patientSnapshot: { name: string };
  doctorSnapshot: { name: string };
  netTotal: number; paymentStatus: string; overallStatus: string;
  tests: Array<{ _id?: string; testSnapshot?: { name?: string }; status?: string }>;
}
// Full visit loaded only when a row is selected
interface DetailVisit extends QueueVisit {
  patientSnapshot: { name: string; age: number; ageUnit: string; gender: string; mobile: string };
}
type PrintPayload = { visit: any; qrDataUrl?: string; format: string };
type ReportFormat = "standard" | "compact" | "letterhead";

function QueueSkeleton() {
  return (
    <>
      {Array.from({ length: 6 }).map((_, i) => (
        <tr key={i}>
          {Array.from({ length: 6 }).map((_, j) => (
            <td key={j}>
              <div style={{ height: 12, background: "#e2e8f0", borderRadius: 3, width: j === 2 ? "80%" : j === 3 ? "60%" : "70%", animation: "pulse 1.5s ease-in-out infinite" }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export default function ReportsPage() {
  const [query, setQuery]               = useState("");
  const [statusFilter, setStatusFilter] = useState("verified");
  const [queue, setQueue]               = useState<QueueVisit[]>([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [detail, setDetail]             = useState<DetailVisit | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [checked, setChecked]           = useState<Record<string, boolean>>({});
  const [format, setFormat]             = useState<ReportFormat>("standard");
  const [payload, setPayload]           = useState<PrintPayload | null>(null);
  const [error, setError]               = useState("");
  const [busy, setBusy]                 = useState(false);

  // Debounce search input so we don't fire on every keystroke
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadQueue = useCallback(async (q: string, status: string) => {
    setQueueLoading(true);
    setError("");
    try {
      // Request summary fields only: select excludes heavy test.results and interpretations
      const qs = new URLSearchParams({ limit: "50" });
      if (status) qs.set("status", status);
      if (q.trim()) qs.set("q", q.trim());
      const data = await api<{ visits: QueueVisit[] }>(`/api/visits?${qs.toString()}`);
      setQueue(data.visits);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setQueueLoading(false);
    }
  }, []);

  // Initial load and filter changes: immediate
  useEffect(() => {
    loadQueue(query, statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  // Search input: debounced 300ms
  function handleQueryChange(v: string) {
    setQuery(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => loadQueue(v, statusFilter), 300);
  }

  // Load full detail ONLY when a row is selected (lazy — avoids pre-loading 50 full visits)
  const loadDetail = useCallback(async (id: string) => {
    if (detail?._id === id) return; // already loaded
    setDetailLoading(true);
    setError("");
    try {
      const v = await api<DetailVisit>(`/api/visits/${id}/results`);
      setDetail(v);
      const next: Record<string, boolean> = {};
      for (const t of v.tests) if (t._id) next[t._id] = t.status === "verified";
      setChecked(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDetailLoading(false);
    }
  }, [detail]);

  const selectedSubIds = detail
    ? detail.tests.filter((t) => t._id && checked[t._id]).map((t) => t._id as string)
    : [];

  async function dispatch(action: "print" | "download") {
    if (!detail || selectedSubIds.length === 0) {
      setError("Select at least one verified test");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api<PrintPayload>("/api/reports/print", {
        method: "POST",
        body: JSON.stringify({ visitId: detail._id, testIds: selectedSubIds, format, action }),
      });
      setPayload({ ...res, format });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <style>{`@keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}`}</style>
      <div className="flex h-full">
        {/* queue list */}
        <div className="w-[560px] shrink-0 border-r flex flex-col overflow-hidden" style={{ borderColor: "var(--border)", background: "white" }}>
          <div className="section-header justify-between">
            <span>Report Dispatch</span>
            {queueLoading && <span style={{ fontSize: 10, color: "#94a3b8" }}>Loading…</span>}
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 border-b" style={{ borderColor: "var(--border-light)" }}>
            <select className="erp-select" style={{ width: 120 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All results</option>
              <option value="verified">Verified</option>
              <option value="partial">Partial</option>
              <option value="pending">Pending</option>
            </select>
            <input
              className="erp-input" style={{ width: 240 }}
              placeholder="Search name / mobile / MRN / invoice…"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") loadQueue(query, statusFilter); }}
            />
            <button className="btn-secondary" onClick={() => loadQueue(query, statusFilter)}>Refresh</button>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Date</th>
                  <th>Patient</th>
                  <th>Doctor</th>
                  <th>Results</th>
                  <th>Payment</th>
                </tr>
              </thead>
              <tbody>
                {queueLoading ? (
                  <QueueSkeleton />
                ) : queue.length === 0 ? (
                  <tr><td colSpan={6} className="text-center text-slate-400" style={{ height: 60 }}>No visits found</td></tr>
                ) : (
                  queue.map((v) => (
                    <tr
                      key={v._id}
                      className={detail?._id === v._id ? "selected" : ""}
                      onClick={() => loadDetail(v._id)}
                      onDoubleClick={() => loadDetail(v._id)}
                      style={{ cursor: "pointer" }}
                    >
                      <td className="font-semibold">{v.invoiceNo}</td>
                      <td className="text-slate-400">{fmtDateTime(v.createdAt)}</td>
                      <td>{v.patientSnapshot?.name}</td>
                      <td className="text-slate-500" style={{ maxWidth: 130 }}>{v.doctorSnapshot?.name}</td>
                      <td><StatusBadge status={v.overallStatus} /></td>
                      <td><PaymentBadge status={v.paymentStatus} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* detail panel */}
        <div className="flex-1 min-w-0 overflow-y-auto">
          {!detail && !detailLoading && (
            <div className="flex items-center justify-center h-full text-sm text-slate-400">
              Select a visit to compose its report
            </div>
          )}
          {detailLoading && (
            <div className="flex items-center justify-center h-full gap-3 text-sm text-slate-400">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: "spin 0.8s linear infinite" }}>
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
              </svg>
              Loading visit…
            </div>
          )}
          {detail && !detailLoading && (
            <div className="p-3 flex flex-col gap-3">
              <div className="panel">
                <div className="section-header justify-between">
                  <span>{detail.invoiceNo} · {detail.patientSnapshot?.name} · {detail.mrn}</span>
                  <span className="font-normal normal-case"><StatusBadge status={detail.overallStatus} /></span>
                </div>
                <div className="flex items-center gap-2 p-2">
                  <label className="erp-label" style={{ marginBottom: 0 }}>Format</label>
                  <select className="erp-select" style={{ width: 150 }} value={format} onChange={(e) => setFormat(e.target.value as ReportFormat)}>
                    <option value="standard">Standard</option>
                    <option value="compact">Compact</option>
                    <option value="letterhead">Letterhead</option>
                  </select>
                  <div className="flex-1" />
                  <button className="btn-secondary" disabled={busy} onClick={() => dispatch("download")}>Download / PDF</button>
                  <button className="btn-primary"   disabled={busy} onClick={() => dispatch("print")}>Print Preview</button>
                </div>
              </div>

              {error && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5">{error}</div>}

              <div className="panel">
                <div className="section-header">Tests in this visit (only verified tests print)</div>
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th style={{ width: 28 }}>Print</th>
                      <th>Test</th>
                      <th>Status</th>
                      <th>Parameters</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.tests.map((t) => (
                      <tr key={t._id} className={t.status === "verified" ? "row-verified" : ""}>
                        <td>
                          <input
                            type="checkbox"
                            disabled={t.status !== "verified"}
                            checked={!!checked[t._id || ""]}
                            onChange={(e) => setChecked((c) => ({ ...c, [t._id || ""]: e.target.checked }))}
                          />
                        </td>
                        <td>{t.testSnapshot?.name}</td>
                        <td><StatusBadge status={t.status || "pending"} /></td>
                        <td className="text-slate-400">{t.status === "verified" ? "Ready" : "Awaiting verification"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {payload && (
        <div id="printable-lab-report" className="fixed inset-0 z-50 overflow-auto" style={{ background: "rgba(0,0,0,0.4)" }}>
          <div className="print-report-root">
            <PrintReport
              visit={payload.visit}
              selectedTestIds={selectedSubIds}
              reportFormat={format}
              qrDataUrl={payload.qrDataUrl}
              onClose={() => setPayload(null)}
            />
          </div>
        </div>
      )}

      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </Shell>
  );
}
