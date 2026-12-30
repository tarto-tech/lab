"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { format } from "date-fns";

const LAB     = process.env.NEXT_PUBLIC_LAB_NAME    || "Sri Siddeshwara Diagnostic";
const TAGLINE = process.env.NEXT_PUBLIC_LAB_TAGLINE || "Your Health Is Our Priority";
const FOOTER  = process.env.NEXT_PUBLIC_LAB_FOOTER  ||
  "Opposite to Government Hospital, Konagatta, Doddaballapura Taluk - 561203 | Ph: 6361483351, 9535444390, 8660577367";
const LOGO    = process.env.NEXT_PUBLIC_LOGO_URL    || "/logo.jpg";

/* ── Shared height model (px @96dpi; mirrors PrintReport engine) ── */
const MAX_BODY_PX = 540;
const PX = { DEPT_LABEL: 34, PANEL_TITLE: 26, PARAM_ROW: 20, SUBTEXT: 14, SECTION_ROW: 22, INTERP: 80, PANEL_SLACK: 8 };

/* ── Types ── */
interface ResultRow {
  parameterName: string; value: string; unit?: string;
  refRangeLow?: number; refRangeHigh?: number; refRangeText?: string;
  flag: string; method?: string; machine?: string;
  resultType?: string; normalValues?: string[];
}
interface PublicTest {
  _id: string;
  testSnapshot: { name: string; category?: string };
  results: ResultRow[];
  verifiedBy?: string; verifiedAt?: string;
}
interface PublicReport {
  invoiceNo: string; mrn?: string;
  patient: { name: string; age?: number; ageUnit?: string; gender?: string; mobile?: string };
  doctor: { name?: string };
  tests: PublicTest[]; reportReady: boolean; pendingCount: number;
  createdAt: string; qrDataUrl?: string;
}

/* ── Helpers ── */
const dt = (s?: string) => (s ? format(new Date(s), "dd/MM/yyyy hh:mm a") : "—");
const isHeading = (r: ResultRow) =>
  (r.resultType ?? "number") === "text" && !r.unit && !r.refRangeText && !r.method;
const refRange = (r: ResultRow) => {
  if (r.refRangeText) return r.refRangeText;
  if (r.refRangeLow != null && r.refRangeHigh != null) return `${r.refRangeLow} - ${r.refRangeHigh}`;
  if (r.refRangeHigh != null) return `Upto ${r.refRangeHigh}`;
  if (r.refRangeLow != null) return `Above ${r.refRangeLow}`;
  return "—";
};
function flagOf(r: ResultRow): { label: string; abn: boolean } {
  if (!r.value || !r.value.trim()) return { label: "", abn: false };
  if (r.flag === "high")     return { label: "H", abn: true };
  if (r.flag === "low")      return { label: "L", abn: true };
  if (r.flag === "abnormal") return { label: "ABN", abn: true };
  const rt = r.resultType ?? "number";
  if (rt !== "number" && r.normalValues?.length) {
    const ok = r.normalValues.some(n => n.toLowerCase() === r.value.toLowerCase().trim());
    if (!ok) return { label: "ABN", abn: true };
  }
  return { label: "", abn: false };
}
const panelH = (t: PublicTest) => {
  let h = PX.PANEL_TITLE + PX.PANEL_SLACK;
  for (const r of t.results) {
    if (isHeading(r)) { h += PX.SECTION_ROW; continue; }
    h += PX.PARAM_ROW + ((r.method || r.machine) ? PX.SUBTEXT : 0);
  }
  return h + PX.INTERP;
};

/* Greedy cross-department packer — same rules as the internal print engine. */
interface Page { panels: Array<{ dept: string; test: PublicTest }>; deptOrder: string[] }
function paginate(tests: PublicTest[]) {
  const deptMap = new Map<string, PublicTest[]>();
  for (const t of tests) {
    const dept = (t.testSnapshot.category || "General").trim() || "General";
    if (!deptMap.has(dept)) deptMap.set(dept, []);
    deptMap.get(dept)!.push(t);
  }
  const pages: Page[] = [];
  let cur: Page = { panels: [], deptOrder: [] };
  let used = 0;
  const flush = () => { if (cur.panels.length > 0) pages.push(cur); };
  const cost = (d: string, t: PublicTest, p: Page) => panelH(t) + (p.deptOrder.includes(d) ? 0 : PX.DEPT_LABEL);
  for (const [dept, list] of deptMap.entries()) {
    for (const t of list) {
      let c = cost(dept, t, cur);
      if (cur.panels.length > 0 && used + c > MAX_BODY_PX) {
        flush(); cur = { panels: [], deptOrder: [] }; used = 0;
        c = cost(dept, t, cur);
      }
      if (!cur.deptOrder.includes(dept)) cur.deptOrder.push(dept);
      cur.panels.push({ dept, test: t });
      used += c;
    }
  }
  flush();
  const lastPageOfDept = new Map<string, number>();
  pages.forEach((p, pi) => { for (const pr of p.panels) lastPageOfDept.set(pr.dept, pi); });
  return { pages, totalPages: pages.length, lastPageOfDept };
}

/* ── Component ── */
export default function PublicReportPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const [report, setReport] = useState<PublicReport | null>(null);
  const [gate, setGate] = useState({ mobileLast4: "" });
  const [state, setState] = useState<"loading" | "gate" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");

  const load = useCallback(async (verification?: { mobileLast4?: string }) => {
    setState("loading"); setMessage("");
    try {
      const qs = new URLSearchParams();
      if (verification?.mobileLast4) qs.set("mobileLast4", verification.mobileLast4);
      const res = await fetch(`/api/reports/public/${encodeURIComponent(token)}${qs.toString() ? `?${qs}` : ""}`);
      const raw = await res.text();
      let data: any = null;
      try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
      if (!res.ok) {
        if (res.status === 403) { setMessage(data?.error?.message || "Verification failed"); setState("gate"); }
        else { setMessage(data?.error?.message || "Report not found"); setState("error"); }
        return;
      }
      setReport(data); setState("ready");
    } catch {
      setMessage("Could not load the report. Check your connection and try again.");
      setState("error");
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const shell: React.CSSProperties = { minHeight: "100vh", background: "#f8fafc", fontFamily: "Inter, Arial, sans-serif" };

  if (state === "loading") return (
    <div style={{ ...shell, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center", color: "#64748b", fontSize: 14 }}>
        <div style={{ fontSize: 32, marginBottom: 12 }}>🧪</div>
        Loading your report…
      </div>
    </div>
  );

  if (state === "error") return (
    <div style={{ ...shell, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "white", borderRadius: 8, padding: 32, maxWidth: 400, textAlign: "center", boxShadow: "0 2px 12px rgba(0,0,0,0.08)" }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>❌</div>
        <div style={{ fontWeight: 700, fontSize: 15, color: "#dc2626", marginBottom: 6 }}>Report Not Found</div>
        <div style={{ fontSize: 12, color: "#64748b" }}>{message || "The link may be invalid or expired."}</div>
        <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 8 }}>Contact the lab if you scanned from a valid invoice.</div>
      </div>
    </div>
  );

  if (state === "gate") return (
    <div style={{ ...shell, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "white", borderRadius: 8, padding: 32, maxWidth: 400, width: "100%", boxShadow: "0 2px 12px rgba(0,0,0,0.08)" }}>
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          {LOGO && <img src={LOGO} alt={LAB} style={{ width: 56, height: 56, objectFit: "contain", margin: "0 auto 8px", display: "block" }} />}
          <div style={{ fontWeight: 700, fontSize: 15, color: "#1d4ed8" }}>{LAB}</div>
          <div style={{ fontSize: 11, color: "#64748b" }}>Secure Report Access</div>
        </div>
        <div style={{ fontSize: 12, color: "#475569", marginBottom: 16, textAlign: "center" }}>
          Enter the last 4 digits of your registered mobile number to view this report.
        </div>
        <input
          style={{ width: "100%", padding: "8px 12px", fontSize: 14, border: "1px solid #cbd5e1", borderRadius: 6, marginBottom: 8, boxSizing: "border-box", textAlign: "center", letterSpacing: 6, fontWeight: 700 }}
          placeholder="_ _ _ _" maxLength={4}
          value={gate.mobileLast4}
          onChange={e => setGate({ mobileLast4: e.target.value.replace(/\D/g, "") })}
          onKeyDown={e => { if (e.key === "Enter") load({ mobileLast4: gate.mobileLast4 }); }}
          autoFocus
        />
        {message && <div style={{ fontSize: 11, color: "#dc2626", marginBottom: 8 }}>{message}</div>}
        <button
          style={{ width: "100%", padding: 10, background: "#1d4ed8", color: "white", border: "none", borderRadius: 6, fontSize: 13, fontWeight: 600, cursor: "pointer" }}
          onClick={() => load({ mobileLast4: gate.mobileLast4 })}
        >View My Report</button>
      </div>
    </div>
  );

  /* ── READY ── */
  const { pages, totalPages, lastPageOfDept } = paginate(report!.tests);
  const nowrap: React.CSSProperties = { whiteSpace: "nowrap" };

  return (
    <div style={shell}>

      {/* Action bar — hidden in print */}
      <div className="no-print" style={{ background: "#1d4ed8", padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {LOGO && <img src={LOGO} alt={LAB} style={{ width: 36, height: 36, objectFit: "contain", borderRadius: 4, background: "white", padding: 2 }} />}
          <div>
            <div style={{ fontWeight: 700, color: "white", fontSize: 13 }}>{LAB}</div>
            <div style={{ fontSize: 10, color: "#bfdbfe" }}>Patient Report Portal</div>
          </div>
        </div>
        <button onClick={() => window.print()} style={{ padding: "8px 18px", background: "white", color: "#1d4ed8", border: "none", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
          🖨 Print / Download PDF
        </button>
      </div>

      <div id="printable-lab-report" style={{ maxWidth: 820, margin: "0 auto", padding: "16px" }}>

        {pages.map((page, pi) => {
          const groups: Array<{ dept: string; tests: PublicTest[] }> = [];
          for (const pr of page.panels) {
            let g = groups.find(x => x.dept === pr.dept);
            if (!g) { g = { dept: pr.dept, tests: [] }; groups.push(g); }
            g.tests.push(pr.test);
          }
          const endingDepts = groups.map(g => g.dept).filter(d => lastPageOfDept.get(d) === pi);

          return (
            <div key={`pubpage-${pi}`} className="report-page" style={{
              width: "210mm", minHeight: "297mm", padding: "8mm 10mm", boxSizing: "border-box",
              display: "flex", flexDirection: "column", justifyContent: "space-between",
              background: "white", margin: "0 auto 16px", boxShadow: "0 1px 6px rgba(0,0,0,0.08)",
            }}>

              {/* Header: logo · title · QR */}
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                <div style={{ width: 64, height: 64, flexShrink: 0 }}>
                  {LOGO && <img src={LOGO} alt={LAB} style={{ width: "100%", height: "100%", objectFit: "contain" }} />}
                </div>
                <div style={{ textAlign: "center", flex: 1 }}>
                  <div style={{ fontWeight: 800, fontSize: 17, color: "#1d4ed8", letterSpacing: "0.04em" }}>{LAB.toUpperCase()}</div>
                  <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>{TAGLINE}</div>
                  <div style={{ fontSize: 9, color: "#94a3b8" }}>Diagnostic Laboratory | Pathology · Biochemistry · Microbiology</div>
                </div>
                <div style={{ textAlign: "center", flexShrink: 0 }}>
                  {report!.qrDataUrl
                    ? <img src={report!.qrDataUrl} alt="Scan QR" style={{ width: 64, height: 64, imageRendering: "pixelated" }} />
                    : <div style={{ width: 64, height: 64, border: "1px dashed #94a3b8", borderRadius: 4, color: "#94a3b8", fontSize: 9, display: "flex", alignItems: "center", justifyContent: "center" }}>QR</div>}
                  <div style={{ fontSize: 8, color: "#475569", marginTop: 2, fontWeight: 600 }}>Scan &amp; Get Report</div>
                </div>
              </div>
              <div style={{ height: 3, background: "#1d4ed8", borderRadius: 2, marginTop: 8, marginBottom: 8 }} />

              {/* Compact patient box */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", border: "1px solid #dbeafe", borderRadius: 6, overflow: "hidden", fontSize: "9.5px", lineHeight: 1.2, marginBottom: 8 }}>
                {[
                  ["Patient Name", report!.patient?.name || "—"],
                  ["Invoice No", report!.invoiceNo],
                  ["Age / Gender", `${report!.patient?.age || "—"} ${report!.patient?.ageUnit || ""} / ${(report!.patient?.gender || "—").toUpperCase()}`],
                  ["Reported On", <span key="ro" style={nowrap}>{dt(report!.createdAt)}</span>],
                  ["Referred By", report!.doctor?.name || "—"],
                  ["Status", report!.reportReady ? "Final Report" : `${report!.pendingCount} test(s) pending`],
                ].map(([label, val]) => (
                  <div key={label as string} style={{ padding: "2px 6px", borderBottom: "1px solid #eff6ff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    <b>{label}:</b> {val}
                  </div>
                ))}
              </div>

              {/* Column header bar */}
              <div style={{ display: "grid", gridTemplateColumns: "42% 18% 16% 24%", background: "linear-gradient(90deg,#1d4ed8,#2563eb)", borderRadius: "4px 4px 0 0", fontSize: 9, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", color: "white" }}>
                {["Test Description", "Observed Values", "Units", "Biological Reff Intervals"].map((h, i) => (
                  <div key={h} style={{ padding: "5px 8px", borderRight: i < 3 ? "1px solid rgba(255,255,255,0.25)" : "none" }}>{h}</div>
                ))}
              </div>

              {groups.map(g => (
                <div key={g.dept} style={{ marginTop: 6 }}>
                  <div style={{ textAlign: "center", fontWeight: 800, fontSize: 11, letterSpacing: "0.12em", background: "linear-gradient(90deg,#1e40af,#2563eb,#1e40af)", color: "white", borderRadius: 3, padding: "6px 10px", marginBottom: 4 }}>
                    {g.dept.toUpperCase()}
                  </div>

                  {g.tests.map(t => (
                    <div key={t._id} style={{ breakInside: "avoid", pageBreakInside: "avoid", marginBottom: 6 }}>
                      <div style={{ fontWeight: 700, fontSize: 10, background: "#f0fdff", borderLeft: "3px solid #0e7490", borderRadius: "0 3px 3px 0", padding: "3px 8px", marginBottom: 2 }}>
                        {t.testSnapshot.name.toUpperCase()}
                      </div>

                      {t.results.map((r, ri) => {
                        if (isHeading(r)) return (
                          <div key={ri} style={{ background: "#f1f5f9", padding: "3px 8px", fontWeight: 800, fontSize: 9, color: "#1d4ed8", textTransform: "uppercase", letterSpacing: "0.07em", borderBottom: "1px solid #e2e8f0" }}>
                            {r.parameterName}
                          </div>
                        );
                        const { label, abn } = flagOf(r);
                        const isQual = (r.resultType ?? "number") !== "number";
                        return (
                          <div key={ri} style={{ display: "grid", gridTemplateColumns: "42% 18% 16% 24%", fontSize: 11, lineHeight: 1.15, borderBottom: "1px solid #f8fafc" }}>
                            <div style={{ padding: "2px 8px", color: "#1e293b" }}>
                              <div>* {r.parameterName}</div>
                              {(r.method || r.machine) && (
                                <div style={{ fontSize: "7.5px", color: "#555", marginTop: 0, lineHeight: 1.15 }}>
                                  {r.method && <span>Method: {r.method}</span>}
                                  {r.method && r.machine && <br />}
                                  {r.machine && <span>Machine: {r.machine}</span>}
                                </div>
                              )}
                            </div>
                            <div style={{ padding: "2px 8px", fontWeight: abn ? 700 : 400, color: abn ? "#dc2626" : "#0f172a" }}>
                              {label && label !== "ABN" && <span style={{ marginRight: 4, fontWeight: 800, color: label === "H" ? "#dc2626" : "#2563eb" }}>{label}&nbsp;&nbsp;</span>}
                              {r.value || "—"}
                            </div>
                            <div style={{ padding: "2px 8px", color: "#64748b" }}>{isQual ? "" : (r.unit || "—")}</div>
                            <div style={{ padding: "2px 8px", color: "#64748b", fontVariantNumeric: "tabular-nums" }}>{refRange(r)}</div>
                          </div>
                        );
                      })}

                      {t.verifiedBy && (
                        <div style={{ fontSize: "8px", color: "#64748b", marginTop: 2 }}>
                          Verified by <b>{t.verifiedBy}</b>{t.verifiedAt ? ` · ${dt(t.verifiedAt)}` : ""}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}

              {endingDepts.map(d => (
                <div key={`end-${d}`} style={{ textAlign: "center", fontSize: 9, letterSpacing: "0.06em", color: "#475569", marginTop: 6 }}>
                  --------- End of the {d} Report ---------
                </div>
              ))}

              {/* spacer + pinned footer */}
              <div style={{ flex: "1 1 auto", minHeight: 0 }} />

              <div style={{ marginTop: "auto", breakInside: "avoid", pageBreakInside: "avoid" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 18 }}>
                  <div style={{ textAlign: "center", width: 170 }}>
                    <div style={{ height: 44, border: "1px dashed #94a3b8", borderRadius: 3, marginBottom: 4, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "7.5px", color: "#94a3b8" }}>Signature</div>
                    <div style={{ fontWeight: 700, fontSize: "9.5px" }}>LAB TECHNICIAN</div>
                    <div style={{ fontSize: 8, color: "#475569" }}>Analyzed &amp; Reported by</div>
                  </div>
                  <div style={{ textAlign: "center", width: 170 }}>
                    <div style={{ height: 44, border: "1px dashed #94a3b8", borderRadius: 3, marginBottom: 4, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "7.5px", color: "#94a3b8" }}>Signature</div>
                    <div style={{ fontWeight: 700, fontSize: "9.5px" }}>{report!.doctor?.name || "Dr. ________"}</div>
                    <div style={{ fontSize: 8, color: "#475569" }}>M.D. Pathology . Approved by</div>
                  </div>
                </div>
                <div style={{ fontSize: "7.5px", letterSpacing: "0.02em", color: "#475569", marginTop: 10 }}>
                  NOT FOR MEDICO-LEGAL PURPOSE. EACH REPORT NEEDS TO BE CORRELATED CLINICALLY FOR A FINAL DIAGNOSIS.
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, marginTop: 3 }}>
                  <span />
                  <span>Page {pi + 1} of {totalPages}</span>
                </div>
                <div style={{ background: "#1d4ed8", color: "white", borderRadius: 4, padding: "6px 10px", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "9px", marginTop: 4 }}>
                  <span style={{ flex: 1 }}>{FOOTER}</span>
                  <span style={{ background: "white", color: "#1d4ed8", fontWeight: 800, fontSize: "7.5px", padding: "2px 8px", borderRadius: 3, whiteSpace: "nowrap" }}>HOME VISIT AVAILABLE</span>
                </div>
              </div>

            </div>
          );
        })}

      </div>

      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 0; }
          html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          .no-print { display: none !important; }
          #printable-lab-report, #printable-lab-report *,
          #printable-lab-report .report-page, #printable-lab-report .report-page * {
            visibility: visible !important; opacity: 1 !important; display: revert !important;
          }
          #printable-lab-report { max-width: none !important; padding: 0 !important; margin: 0 !important; }
          #printable-lab-report .report-page {
            display: flex !important; flex-direction: column !important; justify-content: space-between !important;
            visibility: visible !important; position: static !important;
            width: 210mm !important; height: 296mm !important; min-height: 296mm !important; overflow: hidden !important;
            margin: 0 !important; margin-bottom: 0 !important; padding: 8mm 10mm !important; box-sizing: border-box !important;
            box-shadow: none !important; page-break-after: always !important; break-after: page !important;
          }
            box-shadow: none !important; page-break-after: always !important; break-after: page !important;
          }
          #printable-lab-report .report-page:last-child { page-break-after: auto !important; break-after: auto !important; }
        }
      `}</style>
    </div>
  );
}
