"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { format } from "date-fns";

const LAB     = process.env.NEXT_PUBLIC_LAB_NAME    || "Sri Siddeshwara Diagnostic";
const TAGLINE = process.env.NEXT_PUBLIC_LAB_TAGLINE || "Your Health Is Our Priority";
const FOOTER  = process.env.NEXT_PUBLIC_LAB_FOOTER  ||
  "Opposite to Government Hospital, Konagatta, Doddaballapura Taluk - 561203 | Ph: 6361483351, 9535444390, 8660577367";
const LOGO    = process.env.NEXT_PUBLIC_LOGO_URL    || "/logo-placeholder.svg";

interface ResultRow {
  parameterName: string; value: string; unit?: string;
  refRangeLow?: number; refRangeHigh?: number; refRangeText?: string;
  flag: string; remarks?: string; method?: string;
  resultType?: string; normalValues?: string[];
}
interface PublicTest {
  _id: string;
  testSnapshot: { name: string; category?: string };
  results: ResultRow[];
  verifiedBy?: string;
  verifiedAt?: string;
}
interface PublicReport {
  invoiceNo: string;
  mrn?: string;
  patient: { name: string; age?: number; ageUnit?: string; gender?: string; mobile?: string };
  doctor: { name?: string };
  tests: PublicTest[];
  reportReady: boolean;
  pendingCount: number;
  createdAt: string;
  qrDataUrl?: string;
}

function dt(s?: string) { return s ? format(new Date(s), "dd/MM/yyyy hh:mm a") : "—"; }
function fd(s?: string) { return s ? format(new Date(s), "dd/MM/yyyy") : "—"; }

function refRange(r: ResultRow) {
  if (r.refRangeText) return r.refRangeText;
  if (r.refRangeLow != null && r.refRangeHigh != null) return `${r.refRangeLow} – ${r.refRangeHigh}`;
  if (r.refRangeHigh != null) return `Upto ${r.refRangeHigh}`;
  if (r.refRangeLow  != null) return `Above ${r.refRangeLow}`;
  return "—";
}

function flagDisplay(r: ResultRow) {
  if (!r.value || !r.value.trim()) return { label: "", abn: false };
  if (r.flag === "high")     return { label: "H ↑", abn: true };
  if (r.flag === "low")      return { label: "L ↓", abn: true };
  if (r.flag === "abnormal") return { label: "ABN", abn: true };
  // Client-side normalValues check for select/text rows
  const rt = r.resultType ?? "number";
  if (rt !== "number" && r.normalValues?.length) {
    const isNormal = r.normalValues.some(n => n.toLowerCase() === r.value.toLowerCase().trim());
    if (!isNormal) return { label: "ABN", abn: true };
  }
  return { label: "", abn: false };
}

export default function PublicReportPage() {
  const params = useParams<{ token: string }>();
  const token  = params?.token ?? "";

  const [report, setReport]   = useState<PublicReport | null>(null);
  const [gate, setGate]       = useState({ mobileLast4: "" });
  const [state, setState]     = useState<"loading" | "gate" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");

  const load = useCallback(async (verification?: { mobileLast4?: string }) => {
    setState("loading");
    setMessage("");
    try {
      const qs = new URLSearchParams();
      if (verification?.mobileLast4) qs.set("mobileLast4", verification.mobileLast4);
      const url = `/api/reports/public/${encodeURIComponent(token)}${qs.toString() ? `?${qs}` : ""}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403) { setMessage(data.error?.message || "Verification failed"); setState("gate"); }
        else                    { setMessage(data.error?.message || "Report not found");    setState("error"); }
        return;
      }
      setReport(data);
      setState("ready");
    } catch {
      setMessage("Could not load the report. Check your connection and try again.");
      setState("error");
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  function handlePrint() { window.print(); }

  /* ── SCREENS ─────────────────────────────────────────────────────────────── */
  if (state === "loading") return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Arial, sans-serif", background: "#f8fafc" }}>
      <div style={{ textAlign: "center", color: "#64748b", fontSize: 14 }}>
        <div style={{ fontSize: 32, marginBottom: 12 }}>🧪</div>
        Loading your report…
      </div>
    </div>
  );

  if (state === "error") return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Arial, sans-serif", background: "#f8fafc" }}>
      <div style={{ background: "white", borderRadius: 8, padding: 32, maxWidth: 400, textAlign: "center", boxShadow: "0 2px 12px rgba(0,0,0,0.08)" }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>❌</div>
        <div style={{ fontWeight: 700, fontSize: 15, color: "#dc2626", marginBottom: 6 }}>Report Not Found</div>
        <div style={{ fontSize: 12, color: "#64748b" }}>{message || "The link may be invalid or expired."}</div>
        <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 8 }}>Contact the lab if you scanned from a valid invoice.</div>
      </div>
    </div>
  );

  if (state === "gate") return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Arial, sans-serif", background: "#f8fafc" }}>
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
          placeholder="_ _ _ _"
          maxLength={4}
          value={gate.mobileLast4}
          onChange={e => setGate({ mobileLast4: e.target.value.replace(/\D/g, "") })}
          onKeyDown={e => { if (e.key === "Enter") load({ mobileLast4: gate.mobileLast4 }); }}
          autoFocus
        />
        {message && <div style={{ fontSize: 11, color: "#dc2626", marginBottom: 8 }}>{message}</div>}
        <button
          style={{ width: "100%", padding: "10px", background: "#1d4ed8", color: "white", border: "none", borderRadius: 6, fontSize: 13, fontWeight: 600, cursor: "pointer" }}
          onClick={() => load({ mobileLast4: gate.mobileLast4 })}
        >
          View My Report
        </button>
      </div>
    </div>
  );

  /* ── READY: full report view ─────────────────────────────────────────────── */
  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", fontFamily: "Inter, Arial, sans-serif" }}>

      {/* Action bar — hidden on print */}
      <div className="no-print" style={{ background: "#1d4ed8", padding: "10px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {LOGO && <img src={LOGO} alt={LAB} style={{ width: 36, height: 36, objectFit: "contain", borderRadius: 4, background: "white", padding: 2 }} />}
          <div>
            <div style={{ fontWeight: 700, color: "white", fontSize: 13 }}>{LAB}</div>
            <div style={{ fontSize: 10, color: "#bfdbfe" }}>Patient Report Portal</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={handlePrint}
            style={{ padding: "8px 18px", background: "white", color: "#1d4ed8", border: "none", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
          >
            🖨 Print / Download PDF
          </button>
        </div>
      </div>

      {/* Report body */}
      <div id="printable-lab-report" style={{ maxWidth: 820, margin: "0 auto", padding: "20px 16px" }}>

        {/* Branded report header */}
        <div style={{ background: "white", borderRadius: 8, padding: "16px 20px", marginBottom: 12, boxShadow: "0 1px 4px rgba(0,0,0,0.07)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {LOGO && <img src={LOGO} alt={LAB} style={{ width: 56, height: 56, objectFit: "contain" }} />}
              <div>
                <div style={{ fontWeight: 800, fontSize: 17, color: "#1d4ed8", letterSpacing: "0.04em" }}>{LAB.toUpperCase()}</div>
                <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>{TAGLINE}</div>
                <div style={{ fontSize: 9, color: "#94a3b8" }}>Diagnostic Laboratory | Pathology · Biochemistry · Microbiology</div>
              </div>
            </div>
            {report!.qrDataUrl && (
              <div style={{ textAlign: "center" }}>
                <img src={report!.qrDataUrl} alt="QR" style={{ width: 60, height: 60 }} />
                <div style={{ fontSize: 8, color: "#64748b", marginTop: 2 }}>Scan to share</div>
              </div>
            )}
          </div>
          <div style={{ height: 3, background: "#1d4ed8", borderRadius: 2, marginTop: 12 }} />
        </div>

        {/* Patient demographics */}
        <div style={{ background: "white", border: "1px solid #cbd5e1", borderRadius: 6, display: "grid", gridTemplateColumns: "1fr 1fr", marginBottom: 12, fontSize: 11.5, overflow: "hidden" }}>
          {[
            ["Patient Name",    report!.patient?.name || "—"],
            ["Invoice No",      report!.invoiceNo],
            ["Age / Gender",    `${report!.patient?.age || "—"} ${report!.patient?.ageUnit || ""} / ${(report!.patient?.gender || "—").toUpperCase()}`],
            ["Report Date",     fd(report!.createdAt)],
            ["Referred By",     report!.doctor?.name || "—"],
            ["Report Status",   report!.reportReady ? "✅ Final Report" : "⏳ Partial — some tests pending"],
          ].map(([label, val]) => (
            <div key={label} style={{ padding: "5px 12px", borderBottom: "1px solid #e2e8f0" }}>
              <span style={{ fontWeight: 700, color: "#374151" }}>{label}: </span>
              <span style={{ color: "#0f172a" }}>{val}</span>
            </div>
          ))}
        </div>

        {/* Test results */}
        {report!.tests.map((t) => {
          const rows = t.results.filter(r => !(r.resultType === "text" && !r.unit && !r.refRangeText && !r.method));
          const headings = t.results.filter(r => r.resultType === "text" && !r.unit && !r.refRangeText && !r.method);
          return (
            <div key={t._id} style={{ background: "white", borderRadius: 6, marginBottom: 14, overflow: "hidden", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}>
              {/* Test name bar */}
              <div style={{ background: "#1d4ed8", color: "white", padding: "7px 14px", fontWeight: 700, fontSize: 12, letterSpacing: "0.04em", display: "flex", justifyContent: "space-between" }}>
                <span>{t.testSnapshot.name.toUpperCase()}</span>
                {t.testSnapshot.category && <span style={{ fontWeight: 400, opacity: 0.8, fontSize: 10 }}>{t.testSnapshot.category}</span>}
              </div>
              {/* Column header */}
              <div style={{ display: "grid", gridTemplateColumns: "38% 18% 16% 28%", background: "#e8eefc", borderBottom: "2px solid #1d4ed8", fontSize: 9, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                {["Test Description", "Observed Values", "Units", "Biological Ref Intervals"].map(h => (
                  <div key={h} style={{ padding: "5px 10px", borderRight: "1px solid #93c5fd" }}>{h}</div>
                ))}
              </div>
              {/* Rows */}
              {t.results.map((r, ri) => {
                // section heading
                if (r.resultType === "text" && !r.unit && !r.refRangeText && !r.method) {
                  return (
                    <div key={ri} style={{ background: "#f1f5f9", padding: "5px 10px", fontWeight: 800, fontSize: 9, color: "#1d4ed8", textTransform: "uppercase", letterSpacing: "0.07em", borderBottom: "1px solid #e2e8f0" }}>
                      {r.parameterName}
                    </div>
                  );
                }
                const { label, abn } = flagDisplay(r);
                const isQual = (r.resultType ?? "number") !== "number";
                return (
                  <div key={ri} style={{ display: "grid", gridTemplateColumns: "38% 18% 16% 28%", fontSize: 11, borderBottom: "1px solid #f1f5f9" }}>
                    <div style={{ padding: "5px 10px", color: "#1e293b" }}>* {r.parameterName}</div>
                    <div style={{ padding: "5px 10px", fontWeight: abn ? 700 : 400, color: abn ? "#dc2626" : "#0f172a" }}>
                      {label && <span style={{ marginRight: 4, fontSize: 10 }}>{label}</span>}
                      {r.value || "—"}
                    </div>
                    <div style={{ padding: "5px 10px", color: "#64748b" }}>{isQual ? "" : (r.unit || "—")}</div>
                    <div style={{ padding: "5px 10px", color: "#64748b", fontVariantNumeric: "tabular-nums" }}>{refRange(r)}</div>
                  </div>
                );
              })}
              {/* Verification */}
              {t.verifiedBy && (
                <div style={{ padding: "4px 12px", fontSize: 9.5, color: "#64748b", background: "#f8fafc", borderTop: "1px solid #e2e8f0" }}>
                  Verified by <b>{t.verifiedBy}</b>{t.verifiedAt ? ` on ${dt(t.verifiedAt)}` : ""}
                </div>
              )}
            </div>
          );
        })}

        {report!.pendingCount > 0 && (
          <div style={{ background: "#fef3c7", border: "1px solid #f59e0b", borderRadius: 6, padding: "8px 14px", fontSize: 11, color: "#92400e", marginBottom: 12 }}>
            ⏳ {report!.pendingCount} test(s) are still being processed. Please check back later.
          </div>
        )}

        {/* Disclaimer + footer */}
        <div style={{ fontSize: 9, color: "#64748b", textAlign: "center", marginBottom: 6, fontStyle: "italic" }}>
          NOT FOR MEDICO-LEGAL PURPOSE. EACH REPORT NEEDS TO BE CORRELATED CLINICALLY FOR A FINAL DIAGNOSIS.
        </div>
        <div style={{ background: "#1d4ed8", color: "white", borderRadius: 6, padding: "8px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 9.5 }}>
          <span>{FOOTER}</span>
          <span style={{ background: "white", color: "#1d4ed8", fontWeight: 800, fontSize: 8, padding: "2px 8px", borderRadius: 3, whiteSpace: "nowrap" }}>HOME VISIT AVAILABLE</span>
        </div>

      </div>

      {/* Print-only: show page break hint */}
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; margin: 0; padding: 0; }
          @page { size: A4; margin: 10mm; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          #printable-lab-report { max-width: 100% !important; padding: 0 !important; }
        }
      `}</style>
    </div>
  );
}
