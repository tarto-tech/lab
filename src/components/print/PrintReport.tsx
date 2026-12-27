"use client";
import { useEffect } from "react";
import { format } from "date-fns";

const LAB    = process.env.NEXT_PUBLIC_LAB_NAME    || "Sri Siddeshwara Diagnostic";
const TAGLINE = process.env.NEXT_PUBLIC_LAB_TAGLINE || "Your Health Is Our Priority";
const FOOTER  = process.env.NEXT_PUBLIC_LAB_FOOTER  ||
  "Opposite to Government Hospital, Konagatta, Doddaballapura Taluk - 561203 | Ph: 6361483351, 9535444390, 8660577367";
const LOGO    = process.env.NEXT_PUBLIC_LOGO_URL    || "/logo-placeholder.svg";

// ── Height estimation constants (all in mm) ──────────────────────────────────
// These approximate the rendered height of each element at the report's font
// sizes (9–10px ≈ 3.3–3.5mm per row), calibrated conservatively so the footer
// is never cut off. Tune here if your lab adds more interpretation text.
const H = {
  HEADER:       22,   // branded header + accent bar
  DEMO:         20,   // 6-row 2-col demographics grid (compact padding)
  COLBAR:        5,   // column header bar + dept label
  GROUP_TITLE:   5,   // "CBC (COMPLETE BLOOD COUNT)" bold line
  PARAM_ROW:     4.5, // one "* parameter" table row
  INTERP:       14,   // interpretation label + bordered box (~3 wrapped lines)
  FOOTER:       34,   // signatures + disclaimer + page indicator + blue bar
  BOTTOM_MARGIN: 4,   // "--- End of department ---" line
};

// Available body height per page (mm) = A4 (297) − top/bottom padding (10+10) − fixed chrome
const PAGE_H_MM = 297 - 10 - 10; // 277mm total usable
const CHROME_H  = H.HEADER + H.DEMO + H.COLBAR + H.FOOTER + H.BOTTOM_MARGIN; // ≈ 85mm
const BODY_H_MM = PAGE_H_MM - CHROME_H; // ≈ 192mm per page for test panels

/** Estimate mm height of a single VisitTest panel (group title + rows + interpretation). */
function panelHeight(t: VisitTest): number {
  const paramCount = t.results.filter(
    (r) => !((r.resultType ?? "number") === "text" && !r.unit && !r.method),
  ).length;
  const subCount = new Set(
    t.results
      .map(r => { const p = r.parameterName.indexOf("|"); return p > -1 ? r.parameterName.slice(0, p) : ""; })
      .filter(Boolean),
  ).size;
  return H.GROUP_TITLE + (paramCount + subCount) * H.PARAM_ROW + H.INTERP;
}

// ── Types ─────────────────────────────────────────────────────────────────────
interface Result {
  parameterName: string; value: string; unit: string;
  refRangeLow?: number; refRangeHigh?: number; refRangeText?: string;
  flag: string; remarks?: string; method?: string; machine?: string;
  calculated?: boolean;
  resultType?: "number" | "select" | "text";
  options?: string[];
  normalValues?: string[];
}
interface VisitTest {
  _id: string; enteredAt?: string; verifiedAt?: string; verifiedBy?: string; status: string;
  testSnapshot: { code?: string; name: string; category?: string; interpretation?: string; method?: string; };
  results: Result[];
}
interface Visit {
  invoiceNo: string; mrn: string; createdAt: string;
  patientSnapshot: { name: string; age: number; ageUnit: string; gender: string; mobile: string; };
  doctorSnapshot: { name: string; }; centerSnapshot?: { name?: string; };
  tests: VisitTest[];
}
interface Props {
  visit: Visit; selectedTestIds: string[];
  reportFormat: "standard" | "compact" | "letterhead";
  qrDataUrl?: string;
  onClose: () => void;
}
interface PageSlice { dept: string; tests: VisitTest[]; pageNum: number; totalPages: number; }

// ── Helpers ───────────────────────────────────────────────────────────────────
type Flag = "" | "L" | "H" | "ABN";
function flagFor(r: Result): Flag {
  const rt = r.resultType ?? "number";
  if (rt === "number") {
    const v = parseFloat(r.value);
    if (Number.isNaN(v)) return "";
    if (r.refRangeLow  != null && v < r.refRangeLow)  return "L";
    if (r.refRangeHigh != null && v > r.refRangeHigh) return "H";
    return "";
  }
  // select / text
  if (!r.value || !r.value.trim()) return "";
  if (r.flag === "abnormal") return "ABN";
  const nv = r.normalValues ?? [];
  if (nv.length === 0) return "";
  return nv.some((n) => n.toLowerCase() === r.value.toLowerCase().trim()) ? "" : "ABN";
}

function isSubHeading(r: Result): boolean {
  return (r.resultType ?? "number") === "text" && !r.unit && !r.refRangeLow && !r.refRangeHigh && !r.refRangeText && !r.method;
}
function refText(r: Result): string {
  if (r.refRangeText)                                             return r.refRangeText;
  if (r.refRangeLow != null && r.refRangeHigh != null)           return `${r.refRangeLow} - ${r.refRangeHigh}`;
  if (r.refRangeHigh != null)                                    return `Upto ${r.refRangeHigh}`;
  if (r.refRangeLow  != null)                                    return `Above ${r.refRangeLow}`;
  return "-";
}

const SAMPLE_BY_DEPT: Record<string, string> = {
  haematology: "Whole Blood (EDTA)", hematology: "Whole Blood (EDTA)",
  biochemistry: "Serum", microbiology: "Urine Sample", endocrinology: "Serum",
};
const INTERP_BY_CODE: Record<string, string> = {
  CBC:   "Complete blood count screens for anaemia, infection and haematological disorders. Abnormal counts should be correlated with peripheral smear examination and clinical findings.",
  LFT:   "Liver function parameters reflect hepatic synthetic and excretory capacity. Deranged values warrant correlation with viral markers, imaging and clinical evaluation.",
  KFT:   "Renal function indices estimate glomerular filtration. Interpret alongside hydration status, medication history and serial trends.",
  LIPID: "Lipid profile stratifies atherogenic cardiovascular risk; therapeutic decisions should follow recognised guidelines and overall clinical context.",
  TSH:   "Thyroid stimulating hormone interpretation is most meaningful with free T4/T3 and the patient's clinical status.",
  FBS:   "Fasting glucose values should be interpreted per current diabetes diagnostic criteria, with confirmation on repeat sampling where borderline.",
  PLBS:  "Post-prandial glucose complements fasting values in assessing glycaemic control; interpret against the meal-to-sample interval.",
  HBA1C: "Glycated haemoglobin reflects mean glycaemia over the preceding 8-12 weeks and should guide therapy in conjunction with daily glucose profiles.",
  URINE: "Urine routine findings support assessment of urinary tract infection, renal parenchymal disease and metabolic abnormality; correlate with urine culture where infection is suspected.",
};
const INTERP_BY_DEPT: Record<string, string> = {
  haematology:  "Haematology indices screen for anaemia, infection and clonal disorders; correlate with peripheral smear and clinical findings.",
  biochemistry: "Biochemical analytes reflect organ function and metabolic state; interpret with clinical context, medications and serial trends.",
};
const DEFAULT_INTERP = "These investigations are supportive of clinical assessment only and must be interpreted in the light of the patient's history, examination and treatment.";

function getInterp(t: VisitTest, dept: string): string {
  return t.testSnapshot.interpretation
    || INTERP_BY_CODE[(t.testSnapshot.code || "").toUpperCase()]
    || INTERP_BY_DEPT[dept.toLowerCase()]
    || DEFAULT_INTERP;
}

/**
 * Splits a department's test list into one or more page slices so that
 * the cumulative panel height on a single page never exceeds BODY_H_MM.
 * Each test is kept whole (never split mid-panel).
 */
function paginateTests(dept: string, tests: VisitTest[], globalPageOffset: number): PageSlice[] {
  const slices: VisitTest[][] = [];
  let current: VisitTest[] = [];
  let usedH = 0;

  for (const t of tests) {
    const h = panelHeight(t);
    if (current.length > 0 && usedH + h > BODY_H_MM) {
      slices.push(current);
      current = [t];
      usedH   = h;
    } else {
      current.push(t);
      usedH += h;
    }
  }
  if (current.length > 0) slices.push(current);

  // We don't know totalPages yet — fill it in after all depts are processed
  return slices.map((s, si) => ({
    dept,
    tests: s,
    pageNum:    globalPageOffset + si + 1,
    totalPages: 0, // placeholder, filled below
  }));
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function PrintReport({ visit, selectedTestIds, reportFormat, qrDataUrl, onClose }: Props) {
  useEffect(() => {
    const timer = setTimeout(() => window.print(), 400);
    return () => clearTimeout(timer);
  }, []);

  const tests = visit.tests.filter(t => selectedTestIds.includes(t._id) && t.status === "verified");

  // Group by department preserving insertion order
  const deptMap = new Map<string, VisitTest[]>();
  for (const t of tests) {
    const dept = (t.testSnapshot.category || "General").trim() || "General";
    if (!deptMap.has(dept)) deptMap.set(dept, []);
    deptMap.get(dept)!.push(t);
  }

  // Build all page slices across all departments, then fill in totalPages
  const allSlices: PageSlice[] = [];
  for (const [dept, deptTests] of deptMap.entries()) {
    const slices = paginateTests(dept, deptTests, allSlices.length);
    allSlices.push(...slices);
  }
  const totalPages = allSlices.length;
  for (const s of allSlices) s.totalPages = totalPages;

  const enteredAt  = tests.map(t => t.enteredAt).filter(Boolean).sort()[0];
  const reportedAt = tests.map(t => t.verifiedAt).filter(Boolean).sort().slice(-1)[0];
  const dt = (s?: string) => s ? format(new Date(s), "dd/MM/yyyy hh:mm a") : "-";
  const collectedOn = dt(visit.createdAt);
  const receivedOn  = dt(enteredAt  || visit.createdAt);
  const reportedOn  = dt(reportedAt || enteredAt || visit.createdAt);

  const fmtClass = reportFormat === "compact" ? "fmt-compact" : reportFormat === "letterhead" ? "fmt-letterhead" : "";
  const groupLabel = (t: VisitTest) =>
    `${t.testSnapshot.code ? t.testSnapshot.code + " (" : ""}${t.testSnapshot.name}${t.testSnapshot.code ? ")" : ""}`.toUpperCase();

  return (
    <div className="print-report-root">
      {allSlices.length === 0 && (
        <div className="report-page rep-sheet" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          No verified tests selected for printing.
        </div>
      )}

      {allSlices.map((slice, idx) => {
        const { dept, tests: sliceTests, pageNum, totalPages: total } = slice;
        const sampleLabel = SAMPLE_BY_DEPT[dept.toLowerCase()] || "Serum";

        return (
          <div key={`${dept}-${idx}`} className={`report-page rep-sheet ${fmtClass}`}>

            {/* ── BRANDED HEADER ── */}
            <div className="rep-header rep-header-branding">
              <div className="rep-logo">
                {LOGO
                  ? <img src={LOGO} alt={LAB} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                  : "LOGO"
                }
              </div>
              <div className="rep-title">
                <h1>{LAB.toUpperCase()}</h1>
                <div className="rep-tagline">{TAGLINE}</div>
                <div className="rep-sub">Diagnostic Laboratory | Pathology . Biochemistry . Microbiology</div>
              </div>
              {/* QR code — top-right, same size as logo */}
              <div className="rep-header-qr">
                {qrDataUrl
                  ? <img src={qrDataUrl} alt="Scan QR" className="rep-qr-img" />
                  : <div className="rep-logo" style={{ opacity: 0.2 }}>QR</div>
                }
                <div className="rep-qr-label">Scan &amp; Get Report</div>
              </div>
            </div>
            <div className="rep-accent" />

            {/* ── PATIENT DEMOGRAPHICS ── */}
            <div className="rep-demo">
              <div><b>Name:</b> <span className="lab">{visit.patientSnapshot?.name}</span></div>
              <div><b>Reg No / MRN:</b> <span className="lab">{visit.mrn}</span></div>
              <div><b>Age / Gender:</b> {visit.patientSnapshot?.age} {visit.patientSnapshot?.ageUnit} / {(visit.patientSnapshot?.gender || "").toUpperCase()}</div>
              <div><b>Invoice No:</b> {visit.invoiceNo}</div>
              <div><b>Referred By:</b> {visit.doctorSnapshot?.name || "-"}</div>
              <div><b>Collected On:</b> {collectedOn}</div>
              <div><b>Sample Tested In:</b> {sampleLabel}</div>
              <div><b>Received On:</b> {receivedOn}</div>
              <div><b>Mobile:</b> {visit.patientSnapshot?.mobile || "-"}</div>
              <div><b>Reported On:</b> {reportedOn}</div>
              <div><b>Report Status:</b> Final Report</div>
              <div><b>Department:</b> {dept}</div>
            </div>

            {/* ── COLUMN HEADER BAR ── */}
            <div className="rep-colbar">
              <div>Test Description</div>
              <div>Observed Values</div>
              <div>Units</div>
              <div>Biological Reff Intervals</div>
            </div>
            <div className="rep-dept">{dept.toUpperCase()}</div>

            {/* ── TEST PANELS ── */}
            {sliceTests.map((t) => {
              const rows: Array<{ kind: "sub" | "param" | "heading"; text?: string; r?: Result }> = [];
              let currentSub: string | null = null;
              for (const r of t.results) {
                if (isSubHeading(r)) { rows.push({ kind: "heading", r }); currentSub = null; continue; }
                const pipe = r.parameterName.indexOf("|");
                const sub  = pipe > -1 ? r.parameterName.slice(0, pipe).trim() : "";
                const name = pipe > -1 ? r.parameterName.slice(pipe + 1).trim() : r.parameterName;
                if (sub && sub !== currentSub) { rows.push({ kind: "sub", text: sub }); currentSub = sub; }
                rows.push({ kind: "param", r: { ...r, parameterName: name } });
              }

              return (
                /* test-panel-block: never split across pages */
                <div key={t._id} className="test-panel-block">
                  <div className="rep-group">{groupLabel(t)}</div>
                  <table className="rep-table">
                    <colgroup>
                      <col style={{ width: "42%" }} />
                      <col style={{ width: "18%" }} />
                      <col style={{ width: "16%" }} />
                      <col style={{ width: "24%" }} />
                    </colgroup>
                    <tbody>
                      {rows.map((row, ri) =>
                        row.kind === "heading" ? (
                          <tr key={ri} style={{ background: "#f1f5f9" }}>
                            <td colSpan={4} style={{ fontWeight: 800, fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.07em", padding: "2.5mm 2mm", color: "#1d4ed8" }}>
                              {row.r!.parameterName}
                            </td>
                          </tr>
                        ) : row.kind === "sub" ? (
                          <tr key={ri}><td className="rep-sub-row" colSpan={4}>{row.text}</td></tr>
                        ) : (() => {
                          const r = row.r!;
                          const f = flagFor(r);
                          const isQual = (r.resultType ?? "number") !== "number";
                          return (
                            <tr key={ri}>
                              <td className="rep-param-name">
                                <div>* {r.parameterName}</div>
                                {(r.method || r.machine) && (
                                  <div className="param-subtext">
                                    {r.method  && <span>Method: {r.method}</span>}
                                    {r.method && r.machine && <br />}
                                    {r.machine && <span>Machine: {r.machine}</span>}
                                  </div>
                                )}
                              </td>
                              <td className="tabular">
                                {f === "ABN" ? (
                                  <span style={{ fontWeight: 800, color: "#dc2626" }}>{r.value}</span>
                                ) : f === "L" ? (
                                  <><span className="rep-flag-L">L&nbsp;&nbsp;</span><span className="rep-val-abn">{r.value}</span></>
                                ) : f === "H" ? (
                                  <><span className="rep-flag-H">H&nbsp;&nbsp;</span><span className="rep-val-abn">{r.value}</span></>
                                ) : (r.value || "-")}
                              </td>
                              <td>{isQual ? "" : (r.unit || "-")}</td>
                              <td className="tabular">{refText(r)}</td>
                            </tr>
                          );
                        })(),
                      )}
                    </tbody>
                  </table>
                  <div className="rep-interp-label">Interpretation ::</div>
                  <div className="rep-interp-box">
                    {getInterp(t, dept)}
                    {t.testSnapshot.method ? <> <span className="rep-method">Method:</span> {t.testSnapshot.method}</> : null}
                    {t.verifiedBy ? <> Verified by {t.verifiedBy}{t.verifiedAt ? ` on ${dt(t.verifiedAt)}` : ""}.</> : null}
                  </div>
                </div>
              );
            })}

            <div className="rep-end">--------- End of the department Report ---------</div>

            {/* flex spacer */}
            <div className="rep-push" />

            {/* ── FOOTER WRAPPER ── */}
            <div className="report-footer-wrapper">
              <div className="rep-signs">
                <div className="rep-sign">
                  <div className="rep-sign-img">Signature</div>
                  <div className="rep-sign-name">LAB TECHNICIAN</div>
                  <div className="rep-sign-role">Analyzed &amp; Reported by</div>
                </div>
              </div>
              <div className="rep-disclaimer">
                NOT FOR MEDICO-LEGAL PURPOSE. EACH REPORT NEEDS TO BE CORRELATED CLINICALLY FOR A FINAL DIAGNOSIS.
              </div>
              <div className="rep-foot-row">
                <span />
                <span>Page {pageNum} of {total}</span>
              </div>
              <div className="rep-footer">
                <span style={{ flex: 1 }}>{FOOTER}</span>
                <span className="rep-badge">HOME VISIT AVAILABLE</span>
              </div>
            </div>

          </div>
        );
      })}

      <button onClick={onClose} className="btn-secondary no-print mt-4" style={{ display: "block" }}>
        Close
      </button>
    </div>
  );
}
