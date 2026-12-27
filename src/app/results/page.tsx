"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Shell from "@/components/layout/Shell";
import { StatusBadge, PaymentBadge } from "@/components/ui/Badge";
import { api, inr, fmtDateTime } from "@/lib/client";

interface ResultRow {
  _id?: string;
  parameterId?: string; parameterName: string; value: string; unit?: string;
  refRangeLow?: number; refRangeHigh?: number; refRangeText?: string;
  flag: string; remarks?: string;
  calculated?: boolean;
  method?: string;
  machine?: string;
  resultType?: "number" | "select" | "text";
  options?: string[];
  normalValues?: string[];
}
interface VisitTest {
  _id: string;
  testSnapshot: { code?: string; name: string; category?: string; price?: number; parameters?: Array<{ _id?: string; name: string; method?: string; machine?: string; calculated?: boolean; resultType?: string; options?: string[]; normalValues?: string[] }> };
  results: ResultRow[];
  status: "pending" | "partial" | "verified";
  enteredBy?: string; verifiedBy?: string; verifiedAt?: string;
}
interface QueueVisit {
  _id: string; invoiceNo: string; mrn: string; createdAt: string;
  patientSnapshot: { name: string; age: number; ageUnit: string; gender: string; mobile: string };
  doctorSnapshot: { name: string };
  netTotal: number; amountDue: number; paymentStatus: string; overallStatus: string;
}
interface DetailVisit extends QueueVisit {
  tests: VisitTest[];
  centerSnapshot: { name: string };
}

type DraftCell = { value: string; remarks: string };
type Drafts = Record<string, Record<string, DraftCell>>; // testSubId → paramKey → cell

// ── LFT auto-calculation ──────────────────────────────────────────────────────
// Maps a *calculated* parameter name to the function that derives its value
// from the current draft of sibling parameters.
// All inputs are looked up by their parameter name (case-insensitive match).

function num(v: string | undefined): number | null {
  if (v == null || v.trim() === "") return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}
function fmt(n: number): string { return n.toFixed(2); }

type CalcFn = (vals: Record<string, string>) => string;

const LFT_CALCS: Array<{ name: string; fn: CalcFn }> = [
  {
    name: "serum bilirubin (indirect)",
    fn: (v) => {
      const total  = num(v["serum bilirubin (total)"]);
      const direct = num(v["serum bilirubin (direct)"]);
      if (total == null || direct == null) return "";
      return fmt(Math.max(0, total - direct));
    },
  },
  {
    name: "serum globulin",
    fn: (v) => {
      const tp  = num(v["serum total protein"]);
      const alb = num(v["serum albumin"]);
      if (tp == null || alb == null) return "";
      return fmt(Math.max(0, tp - alb));
    },
  },
  {
    name: "albumin/globulin (a/g) ratio",
    fn: (v) => {
      const alb  = num(v["serum albumin"]);
      const glob = num(v["serum globulin"]);
      if (alb == null || glob == null || glob === 0) return "";
      return fmt(alb / glob);
    },
  },
  {
    name: "sgot/sgpt ratio",
    fn: (v) => {
      const ast = num(v["sgot (ast)"]);
      const alt = num(v["sgpt (alt)"]);
      if (ast == null || alt == null || alt === 0) return "";
      return fmt(ast / alt);
    },
  },
];

/**
 * After editing any value inside an LFT test, re-run all four calc rules.
 * Returns a new draft map for that test with the derived fields updated.
 * Globulin feeds into A/G Ratio, so we run two passes to handle the dependency.
 */
function applyLftCalcs(
  testDraft: Record<string, DraftCell>,
  results: ResultRow[],
): Record<string, DraftCell> {
  if (!results.some((r) => LFT_CALCS.some((c) => r.parameterName.toLowerCase() === c.name))) return testDraft;

  // Build key-lookup: paramKey → lowercase name (for input params)
  const keyToName: Record<string, string> = {};
  for (const r of results) keyToName[r.parameterId ?? r.parameterName] = r.parameterName.toLowerCase();

  // Build name-lookup: lowercase name → draft value (for formula inputs)
  const nameToKey: Record<string, string> = {};
  for (const r of results) nameToKey[r.parameterName.toLowerCase()] = r.parameterId ?? r.parameterName;

  let draft = { ...testDraft };

  // Two passes: first derives globulin (needed by A/G), second uses it.
  for (let pass = 0; pass < 2; pass++) {
    const vals: Record<string, string> = {};
    for (const [key, cell] of Object.entries(draft)) vals[keyToName[key] ?? key] = cell.value;

    for (const calc of LFT_CALCS) {
      const targetKey = nameToKey[calc.name];
      if (!targetKey) continue; // this test doesn't have this field
      const result = calc.fn(vals);
      if (draft[targetKey]?.value !== result) {
        draft = { ...draft, [targetKey]: { value: result, remarks: draft[targetKey]?.remarks ?? "" } };
        // update vals for next calc in same pass
        vals[calc.name] = result;
      }
    }
  }

  return draft;
}

export default function ResultsPage() {
  const [statusFilter, setStatusFilter] = useState("pending");
  const [query, setQuery] = useState("");
  const [queue, setQueue] = useState<QueueVisit[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailVisit | null>(null);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadQueue = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("status", statusFilter);
      if (query.trim()) qs.set("q", query.trim());
      const data = await api<{ visits: QueueVisit[] }>(`/api/visits?${qs.toString()}`);
      setQueue(data.visits);
    } catch (e) { setError((e as Error).message); }
  }, [statusFilter, query]);

  useEffect(() => { loadQueue(); }, [loadQueue]);

  const loadDetail = useCallback(async (id: string) => {
    setError("");
    try {
      const v = await api<DetailVisit>(`/api/visits/${id}/results`);
      setSelectedId(id);
      setDetail(v);
      const next: Drafts = {};
      for (const t of v.tests) {
        const raw: Record<string, DraftCell> = {};
        for (const r of t.results) raw[r.parameterId ?? r.parameterName] = { value: r.value || "", remarks: r.remarks || "" };
        // Run calcs on load so saved drafts that have source values also show derived values
        next[t._id] = applyLftCalcs(raw, t.results);
      }
      setDrafts(next);
    } catch (e) { setError((e as Error).message); }
  }, []);

  function draftValue(testSubId: string, paramKey: string): DraftCell {
    return drafts[testSubId]?.[paramKey] ?? { value: "", remarks: "" };
  }

  function setDraft(testSubId: string, paramKey: string, patch: Partial<DraftCell>, allResults: ResultRow[]) {
    setDrafts((d) => {
      const existing = d[testSubId] ?? {};
      const updated = { ...existing, [paramKey]: { ...draftValue(testSubId, paramKey), ...patch } };
      return { ...d, [testSubId]: applyLftCalcs(updated, allResults) };
    });
  }

  function previewFlag(r: ResultRow, value: string): string {
    const rt = r.resultType ?? "number";
    if (rt === "number") {
      const v = parseFloat(value);
      if (Number.isNaN(v) || r.refRangeLow == null || r.refRangeHigh == null) return "normal";
      if (v < r.refRangeLow) return "low";
      if (v > r.refRangeHigh) return "high";
      return "normal";
    }
    // select / text
    if (!value || !value.trim()) return "normal";
    const nv = r.normalValues ?? [];
    if (nv.length === 0) return "normal";
    return nv.some((n) => n.toLowerCase() === value.toLowerCase().trim()) ? "normal" : "abnormal";
  }

  // Merge parameter-level metadata (method, calculated) from testSnapshot into result rows
  function enrichResults(t: VisitTest): ResultRow[] {
    const paramMeta = new Map<string, { method?: string; machine?: string; calculated?: boolean; resultType?: string; options?: string[]; normalValues?: string[] }>();
    for (const p of t.testSnapshot.parameters ?? []) {
      paramMeta.set(p.name, { method: p.method, machine: p.machine, calculated: p.calculated, resultType: p.resultType, options: p.options, normalValues: p.normalValues });
    }
    return t.results.map((r) => {
      const meta = paramMeta.get(r.parameterName);
      return {
        ...r,
        method: r.method ?? meta?.method,
        machine: r.machine ?? meta?.machine,
        calculated: r.calculated ?? meta?.calculated,
        resultType: r.resultType ?? (meta?.resultType as "number" | "select" | "text" | undefined) ?? "number",
        options: r.options ?? meta?.options ?? [],
        normalValues: r.normalValues ?? meta?.normalValues ?? [],
      };
    });
  }

  async function submitTest(test: VisitTest, action: "draft" | "verify") {
    if (!detail) return;
    setBusy(test._id);
    setError("");
    try {
      const enriched = enrichResults(test);
      const results = enriched.map((r) => {
        const key = r.parameterId ?? r.parameterName;
        const d = draftValue(test._id, key);
        return { parameterId: key, value: d.value, remarks: d.remarks };
      });
      await api(`/api/visits/${detail._id}/tests/${test._id}`, {
        method: "PATCH",
        body: JSON.stringify({ action, results }),
      });
      await loadDetail(detail._id);
      await loadQueue();
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }

  const queuesByStatus = useMemo(() => queue, [queue]);

  return (
    <Shell>
      <div className="flex h-full">
        {/* queue */}
        <div className="w-[560px] shrink-0 border-r flex flex-col overflow-hidden" style={{ borderColor: "var(--border)", background: "white" }}>
          <div className="section-header">Result Entry Queue</div>
          <div className="flex items-center gap-2 px-3 py-1.5 border-b" style={{ borderColor: "var(--border-light)" }}>
            <select className="erp-select" style={{ width: 120 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All</option>
              <option value="pending">Pending</option>
              <option value="partial">Partial</option>
              <option value="verified">Verified</option>
            </select>
            <input className="erp-input" style={{ width: 240 }}
              placeholder="Search name / mobile / MRN / invoice…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") loadQueue(); }}
            />
            <button className="btn-secondary" onClick={loadQueue}>Refresh</button>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th style={{ width: 24 }}> </th>
                  <th>Invoice</th><th>Patient</th><th>Age/Sex</th><th>Doctor</th><th>Status</th>
                  <th style={{ width: 30 }}>→</th>
                </tr>
              </thead>
              <tbody>
                {queuesByStatus.map((v) => (
                  <tr key={v._id} className={selectedId === v._id ? "selected" : ""} onClick={() => loadDetail(v._id)} onDoubleClick={() => loadDetail(v._id)} style={{ cursor: "pointer" }}>
                    <td><input type="checkbox" checked={selectedId === v._id} readOnly /></td>
                    <td className="font-semibold">{v.invoiceNo}</td>
                    <td>{v.patientSnapshot?.name}</td>
                    <td className="text-slate-500">{v.patientSnapshot?.age}{v.patientSnapshot?.ageUnit?.[0]} / {v.patientSnapshot?.gender?.[0]?.toUpperCase()}</td>
                    <td className="text-slate-500" style={{ maxWidth: 130 }}>{v.doctorSnapshot?.name}</td>
                    <td><StatusBadge status={v.overallStatus} /></td>
                    <td className="text-slate-400">›</td>
                  </tr>
                ))}
                {queue.length === 0 && <tr><td colSpan={7} className="text-center text-slate-400" style={{ height: 60 }}>Queue is clear</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        {/* parameter entry */}
        <div className="flex-1 min-w-0 overflow-y-auto">
          {!detail && <div className="flex items-center justify-center h-full text-sm text-slate-400">Select or double-click a visit in the queue to load results entry</div>}
          {detail && (
            <div className="p-3 flex flex-col gap-3">
              <div className="panel">
                <div className="section-header justify-between">
                  <span>{detail.invoiceNo} · {detail.patientSnapshot?.name}</span>
                  <span className="flex items-center gap-2 font-normal normal-case">
                    <StatusBadge status={detail.overallStatus} />
                    <PaymentBadge status={detail.paymentStatus} />
                    <span className="text-slate-400">{inr(detail.netTotal)}</span>
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 p-2 text-xs">
                  <div><span className="text-slate-400">MRN: </span>{detail.mrn}</div>
                  <div><span className="text-slate-400">Age/Sex: </span>{detail.patientSnapshot?.age} {detail.patientSnapshot?.ageUnit} / {detail.patientSnapshot?.gender}</div>
                  <div><span className="text-slate-400">Mobile: </span>{detail.patientSnapshot?.mobile}</div>
                  <div><span className="text-slate-400">Doctor: </span>{detail.doctorSnapshot?.name}</div>
                  <div><span className="text-slate-400">Registered: </span>{fmtDateTime(detail.createdAt)}</div>
                  <div><span className="text-slate-400">Invoice total: </span>{inr(detail.netTotal)}</div>
                </div>
              </div>

              {error && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5">{error}</div>}

              {detail.tests.map((t) => {
                const locked = t.status === "verified";
                const enriched = enrichResults(t);
                return (
                  <div key={t._id} className="panel">
                    <div className="section-header justify-between">
                      <span>{t.testSnapshot.name}{t.testSnapshot.category ? ` · ${t.testSnapshot.category}` : ""}</span>
                      <span className="flex items-center gap-2 font-normal normal-case">
                        <StatusBadge status={t.status} />
                        {locked && <span className="text-2xs text-slate-400">🔒 locked by {t.verifiedBy} {fmtDateTime(t.verifiedAt)}</span>}
                      </span>
                    </div>
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>Parameter</th>
                          <th style={{ width: 150 }}>Result</th>
                          <th style={{ width: 80 }}>Unit</th>
                          <th style={{ width: 160 }}>Reference Range</th>
                          <th>Remarks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {enriched.map((r) => {
                          const key = r.parameterId ?? r.parameterName;
                          const d = draftValue(t._id, key);
                          const rt = r.resultType ?? "number";
                          // sub-heading rows (PHYSICAL EXAMINATION, etc.)
                          const isHeading = rt === "text" && !r.unit && !r.refRangeLow && !r.refRangeHigh && !r.refRangeText && !r.method;
                          if (isHeading) {
                            return (
                              <tr key={key} style={{ background: "#f1f5f9" }}>
                                <td colSpan={5} style={{ fontWeight: 700, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", padding: "4px 8px", color: "#1d4ed8" }}>
                                  {r.parameterName}
                                </td>
                              </tr>
                            );
                          }
                          const isCalc = r.calculated === true;
                          const displayValue = locked ? r.value : d.value;
                          const flag = locked ? r.flag : previewFlag(r, displayValue);
                          const isAbnormal = flag === "abnormal";
                          const flagColor = flag === "low" ? "#2563eb" : flag === "high" ? "#dc2626" : isAbnormal ? "#dc2626" : undefined;
                          return (
                            <tr key={key} style={{ background: isCalc ? "#f8fafc" : undefined }}>
                              <td>
                                <div>{r.parameterName}</div>
                                {r.method && <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 1 }}>{r.method}</div>}
                              </td>
                              <td>
                                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                  {rt === "select" && !locked && !isCalc ? (
                                    <select
                                      className="erp-select"
                                      style={{ borderColor: flagColor, color: flagColor ?? undefined, fontWeight: flagColor ? 700 : undefined }}
                                      value={displayValue}
                                      onChange={(e) => setDraft(t._id, key, { value: e.target.value }, t.results)}
                                    >
                                      <option value="">— select —</option>
                                      {(r.options ?? []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                                    </select>
                                  ) : (
                                    <input
                                      className="erp-input tabular"
                                      style={{
                                        borderColor: flagColor,
                                        background: isCalc ? "#f1f5f9" : undefined,
                                        color: flagColor ?? (isCalc ? "#475569" : undefined),
                                        fontWeight: flagColor ? 700 : undefined,
                                        cursor: isCalc ? "not-allowed" : undefined,
                                      }}
                                      readOnly={isCalc || locked}
                                      disabled={locked}
                                      value={displayValue}
                                      onChange={(e) => !isCalc && !locked && setDraft(t._id, key, { value: e.target.value }, t.results)}
                                      title={isCalc ? "Calculated automatically" : undefined}
                                    />
                                  )}
                                  {flag === "high" && <span style={{ fontSize: 10, fontWeight: 800, color: "#dc2626", minWidth: 12 }}>H</span>}
                                  {flag === "low"  && <span style={{ fontSize: 10, fontWeight: 800, color: "#2563eb", minWidth: 12 }}>L</span>}
                                  {isAbnormal      && <span style={{ fontSize: 10, fontWeight: 800, color: "#dc2626", minWidth: 16 }}>ABN</span>}
                                  {isCalc && !locked && (
                                    <span style={{ fontSize: 9, color: "#94a3b8" }} title="Auto-calculated">⟳</span>
                                  )}
                                </div>
                              </td>
                              <td className="text-slate-500">{r.unit}</td>
                              <td className="tabular text-slate-500">
                                {r.refRangeText || (r.refRangeLow != null && r.refRangeHigh != null ? `${r.refRangeLow} – ${r.refRangeHigh}` : "—")}
                              </td>
                              <td>
                                <input
                                  className="erp-input"
                                  disabled={locked || isCalc || rt === "select"}
                                  value={locked ? (r.remarks || "") : d.remarks}
                                  onChange={(e) => !locked && !isCalc && rt !== "select" && setDraft(t._id, key, { remarks: e.target.value }, t.results)}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {!locked && (
                      <div className="flex gap-2 justify-end p-2 border-t" style={{ borderColor: "var(--border-light)" }}>
                        <button className="btn-secondary" disabled={busy === t._id} onClick={() => submitTest(t, "draft")}>Save Draft</button>
                        <button className="btn-primary" disabled={busy === t._id} onClick={() => submitTest(t, "verify")}>Verify & Lock</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}
