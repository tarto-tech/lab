"use client";
import { useEffect } from "react";
import { format } from "date-fns";

const LAB     = process.env.NEXT_PUBLIC_LAB_NAME    || "Sri Siddeshwara Diagnostic";
const TAGLINE = process.env.NEXT_PUBLIC_LAB_TAGLINE || "Your Health Is Our Priority";
const FOOTER  = process.env.NEXT_PUBLIC_LAB_FOOTER  ||
  "Opposite to Government Hospital, Konagatta, Doddaballapura Taluk - 561203 | Ph: 6361483351, 9535444390, 8660577367";
const LOGO    = process.env.NEXT_PUBLIC_LOGO_URL    || "/logo.jpg";

/* ── Height model (px @ 96dpi, A4 = 297mm ≈ 1122px) ──────────────────────────
 * Per-page chrome reserves: page padding (2×8mm ≈ 60px) + branded header with
 * logo/QR (~100px) + accent (~8px) + compact patient box (~100px) + column
 * header bar (~26px) + signature row/disclaimer/page line/blue footer (~130px)
 * + ~30px safety buffer. That leaves a conservative body target of 620px for
 * department panels. Panels are packed greedily across departments so short
 * categories share a page; a page is only ever opened to host a panel, so a
 * footer/signature-only page is structurally impossible. */
const MAX_BODY_PX = 540;
const PX = {
  DEPT_LABEL: 34,   // centred uppercase department heading bar (2mm padding + text)
  PANEL_TITLE: 26, // group title row + margins + 8px slack
  PARAM_ROW: 20,    // one "* parameter" row (name may wrap to 2 lines)
  SUBTEXT: 14,      // Method:/Machine: muted line (may wrap on long strings)
  SECTION_ROW: 22,  // PHYSICAL EXAMINATION style bold sub-heading row
  INTERP: 80,       // Interpretation label + bordered box incl. wrapped lines
  PANEL_SLACK: 8,   // inter-panel margin safety
};

/* ── Types ──────────────────────────────────────────────────────────────────── */
interface Result {
  parameterName: string; value: string; unit: string;
  refRangeLow?: number; refRangeHigh?: number; refRangeText?: string;
  flag: string; remarks?: string; method?: string; machine?: string;
  calculated?: boolean;
  resultType?: "number" | "select" | "text";
  options?: string[]; normalValues?: string[];
}
interface VisitTest {
  _id: string; enteredAt?: string; verifiedAt?: string; verifiedBy?: string; status: string;
  testSnapshot: { code?: string; name: string; category?: string; interpretation?: string; method?: string; };
  results: Result[];
}
interface Visit {
  invoiceNo: string; mrn: string; createdAt: string;
  patientSnapshot: { name: string; age: number; ageUnit: string; gender: string; mobile: string; };
  doctorSnapshot: { name: string; };
  centerSnapshot?: { name?: string };
  tests: VisitTest[];
}
interface Props {
  visit: Visit; selectedTestIds: string[];
  reportFormat: "standard" | "compact" | "letterhead";
  qrDataUrl?: string;
  onClose: () => void;
}

/* ── Flag / range helpers ────────────────────────────────────────────────────── */
type Flag = "" | "L" | "H" | "ABN";
function isSubHeading(r: Result): boolean {
  return (r.resultType ?? "number") === "text" && !r.unit && !r.refRangeLow && !r.refRangeHigh && !r.refRangeText && !r.method;
}
function flagFor(r: Result): Flag {
  const rt = r.resultType ?? "number";
  if (rt === "number") {
    const v = parseFloat(r.value);
    if (Number.isNaN(v)) return "";
    if (r.refRangeLow  != null && v < r.refRangeLow)  return "L";
    if (r.refRangeHigh != null && v > r.refRangeHigh) return "H";
    return "";
  }
  if (!r.value || !r.value.trim()) return "";
  if (r.flag === "abnormal") return "ABN";
  const nv = r.normalValues ?? [];
  if (nv.length === 0) return "";
  return nv.some(n => n.toLowerCase() === r.value.toLowerCase().trim()) ? "" : "ABN";
}
function refText(r: Result): string {
  if (r.refRangeText)                                   return r.refRangeText;
  if (r.refRangeLow != null && r.refRangeHigh != null)  return `${r.refRangeLow} - ${r.refRangeHigh}`;
  if (r.refRangeHigh != null)                          return `Upto ${r.refRangeHigh}`;
  if (r.refRangeLow != null)                           return `Above ${r.refRangeLow}`;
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

/* ── Height-aware pagination engine ─────────────────────────────────────────── */
interface PanelRef { dept: string; test: VisitTest }
interface ReportPage { panels: PanelRef[]; deptOrder: string[] }
interface PagedReport {
  pages: ReportPage[];
  totalPages: number;
  /** dept → index of the LAST page carrying any of its panels (end-marker). */
  lastPageOfDept: Map<string, number>;
}

/** Estimated px height of one .test-panel-block (title + rows + subtext + interp). */
function panelHeightPx(t: VisitTest): number {
  let h = PX.PANEL_TITLE + PX.PANEL_SLACK;
  for (const r of t.results) {
    if (isSubHeading(r)) { h += PX.SECTION_ROW; continue; }
    h += PX.PARAM_ROW + ((r.method || r.machine) ? PX.SUBTEXT : 0);
  }
  return h + PX.INTERP;
}

/**
 * Greedy packer across ALL departments:
 *  - panels are atomic (.test-panel-block never splits),
 *  - a department label costs PX.DEPT_LABEL once per page it appears on,
 *  - short departments share one page whenever they fit in MAX_BODY_PX,
 *  - a new page is opened ONLY to host a panel — a footer/signature-only page
 *    cannot exist by construction.
 */
function paginate(allTests: VisitTest[]): PagedReport {
  const deptMap = new Map<string, VisitTest[]>();
  for (const t of allTests) {
    const dept = (t.testSnapshot.category || "General").trim() || "General";
    if (!deptMap.has(dept)) deptMap.set(dept, []);
    deptMap.get(dept)!.push(t);
  }

  const pages: ReportPage[] = [];
  const lastPageOfDept = new Map<string, number>();
  let cur: ReportPage = { panels: [], deptOrder: [] };
  let used = 0;

  const flush = () => { if (cur.panels.length > 0) pages.push(cur); };
  const costOf = (dept: string, t: VisitTest, page: ReportPage) =>
    panelHeightPx(t) + (page.deptOrder.includes(dept) ? 0 : PX.DEPT_LABEL);

  for (const [dept, tests] of deptMap.entries()) {
    for (const t of tests) {
      const cost = costOf(dept, t, cur);
      if (cur.panels.length > 0 && used + cost > MAX_BODY_PX) {
        flush();
        cur = { panels: [], deptOrder: [] };
        used = 0;
      }
      const finalCost = costOf(dept, t, cur);
      if (!cur.deptOrder.includes(dept)) cur.deptOrder.push(dept);
      cur.panels.push({ dept, test: t });
      used += finalCost;
      lastPageOfDept.set(dept, pages.length); // will be pages.length once flushed
    }
  }
  flush();

  // fix lastPageOfDept against final page indices
  const fixed = new Map<string, number>();
  pages.forEach((p, pi) => {
    for (const pr of p.panels) fixed.set(pr.dept, pi);
  });

  return { pages, totalPages: pages.length, lastPageOfDept: fixed };
}

/* ── Component ───────────────────────────────────────────────────────────────── */
export default function PrintReport({ visit, selectedTestIds, reportFormat, qrDataUrl, onClose }: Props) {
  useEffect(() => {
    const timer = setTimeout(() => window.print(), 800);
    return () => clearTimeout(timer);
  }, []);

  const tests = visit.tests.filter(t => selectedTestIds.includes(t._id) && t.status === "verified");
  const { pages, totalPages, lastPageOfDept } = paginate(tests);

  const enteredAt  = tests.map(t => t.enteredAt).filter(Boolean).sort()[0];
  const reportedAt = tests.map(t => t.verifiedAt).filter(Boolean).sort().slice(-1)[0];
  const dt  = (s?: string) => (s ? format(new Date(s), "dd/MM/yyyy hh:mm a") : "-");
  const nowrap = { whiteSpace: "nowrap" as const };
  const collectedOn = dt(visit.createdAt);
  const receivedOn  = dt(enteredAt  || visit.createdAt);
  const reportedOn  = dt(reportedAt || enteredAt || visit.createdAt);

  const fmtClass = reportFormat === "compact" ? "fmt-compact" : reportFormat === "letterhead" ? "fmt-letterhead" : "";
  const groupLabel = (t: VisitTest) =>
    `${t.testSnapshot.code ? t.testSnapshot.code + " (" : ""}${t.testSnapshot.name}${t.testSnapshot.code ? ")" : ""}`.toUpperCase();

  return (
    <div className="print-report-root">
      {totalPages === 0 && (
        <div className="report-page rep-sheet" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          No verified tests selected for printing.
        </div>
      )}

      {pages.map((page, pi) => {
        const pageNum = pi + 1;
        // group this page's panels by department, preserving order
        const groups: Array<{ dept: string; tests: VisitTest[] }> = [];
        for (const pr of page.panels) {
          let g = groups.find(x => x.dept === pr.dept);
          if (!g) { g = { dept: pr.dept, tests: [] }; groups.push(g); }
          g.tests.push(pr.test);
        }
        // end markers: only on the LAST page of each department
        const endingDepts = groups.map(g => g.dept).filter(d => lastPageOfDept.get(d) === pi);

        return (
          <div key={`page-${pi}`} className={`report-page rep-sheet ${fmtClass}`}>

            {/* ── BRANDED HEADER (logo · title · QR) ── */}
            <div className="rep-header rep-header-branding">
              <div className="rep-logo">
                {LOGO
                  ? <img src={LOGO} alt={LAB} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                  : "LOGO"}
              </div>
              <div className="rep-title">
                <h1>{LAB.toUpperCase()}</h1>
                <div className="rep-tagline">{TAGLINE}</div>
                <div className="rep-sub">Diagnostic Laboratory | Pathology . Biochemistry . Microbiology</div>
              </div>
              <div className="rep-header-qr">
                {qrDataUrl
                  ? <img src={qrDataUrl} alt="Scan QR" className="rep-qr-img" />
                  : <div className="rep-logo" style={{ opacity: 0.2 }}>QR</div>}
                <div className="rep-qr-label">Scan &amp; Get Report</div>
              </div>
            </div>
            <div className="rep-accent" />

            {/* ── PATIENT DETAILS (compact, dates nowrap) ── */}
            <div className="rep-demo">
              <div><b>Name:</b> <span className="lab">{visit.patientSnapshot?.name}</span></div>
              <div><b>Reg No / MRN:</b> <span className="lab">{visit.mrn}</span></div>
              <div><b>Age / Gender:</b> {visit.patientSnapshot?.age} {visit.patientSnapshot?.ageUnit} / {(visit.patientSnapshot?.gender || "").toUpperCase()}</div>
              <div><b>Invoice No:</b> {visit.invoiceNo}</div>
              <div><b>Referred By:</b> {visit.doctorSnapshot?.name || "-"}</div>
              <div><b>Collected On:</b> <span style={nowrap}>{collectedOn}</span></div>
              <div><b>Sample Tested In:</b> {groups.length === 1 ? (SAMPLE_BY_DEPT[groups[0].dept.toLowerCase()] || "Serum") : "As Panel"}</div>
              <div><b>Received On:</b> <span style={nowrap}>{receivedOn}</span></div>
              <div><b>Mobile:</b> {visit.patientSnapshot?.mobile || "-"}</div>
              <div><b>Reported On:</b> <span style={nowrap}>{reportedOn}</span></div>
              <div><b>Report Status:</b> Final Report</div>
              <div><b>Department:</b> {groups.map(g => g.dept).join(", ")}</div>
            </div>

            {/* ── COLUMN HEADER BAR ── */}
            <div className="rep-colbar">
              <div>Test Description</div>
              <div>Observed Values</div>
              <div>Units</div>
              <div>Biological Reff Intervals</div>
            </div>

            {groups.map(g => (
              <div key={g.dept} className="dept-group-block">
                {/* centred uppercase department heading */}
                <div className="rep-dept">{g.dept.toUpperCase()}</div>

                {/* panels — each atomic */}
                {g.tests.map(t => {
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
                              <tr key={ri} className="rep-section-row">
                                <td colSpan={4} className="rep-section-cell">{row.r!.parameterName}</td>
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
                                        {r.method && <span>Method: {r.method}</span>}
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
                        {getInterp(t, g.dept)}
                        {t.testSnapshot.method ? <> <span className="rep-method">Method:</span> {t.testSnapshot.method}</> : null}
                        {t.verifiedBy ? <> Verified by {t.verifiedBy}{t.verifiedAt ? ` on ${dt(t.verifiedAt)}` : ""}.</> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

            {/* end marker — ONLY on the last page of each department */}
            {endingDepts.map(d => (
              <div key={`end-${d}`} className="rep-end">--------- End of the {d} Report ---------</div>
            ))}

            {/* flex spacer pushes footer to the bottom edge */}
            <div className="rep-push" />

            {/* ── FOOTER WRAPPER (signatures · disclaimer · page · blue bar) ── */}
            <div className="report-footer-wrapper">
              <div className="rep-signs">
                <div className="rep-sign">
                  <div className="rep-sign-img">Signature</div>
                  <div className="rep-sign-name">LAB TECHNICIAN</div>
                  <div className="rep-sign-role">Analyzed &amp; Reported by</div>
                </div>
                <div className="rep-sign">
                  <div className="rep-sign-img">Signature</div>
                  <div className="rep-sign-name">{visit.doctorSnapshot?.name || "Dr. ________"}</div>
                  <div className="rep-sign-role">M.D. Pathology . Approved by</div>
                </div>
              </div>
              <div className="rep-disclaimer">
                NOT FOR MEDICO-LEGAL PURPOSE. EACH REPORT NEEDS TO BE CORRELATED CLINICALLY FOR A FINAL DIAGNOSIS.
              </div>
              <div className="rep-foot-row">
                <span />
                <span>Page {pageNum} of {totalPages}</span>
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
