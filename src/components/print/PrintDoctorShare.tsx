"use client";
import { useEffect } from "react";
import { fmtDate } from "@/lib/client";
const LAB = process.env.NEXT_PUBLIC_LAB_NAME || "Sri Siddeshwara Diagnostic";

export interface ShareRow {
  doctorId: string;
  doctorName: string;
  qualification?: string;
  shareType?: string;
  shareValue?: number;
  tdsPercent?: number;
  visitCount: number;
  grossBilled: number;
  doctorShare: number;
  tdsAmount: number;
  netPayable: number;
  settledTotal: number;
  outstanding: number;
  settlementCount?: number;
  lastSettledAt?: string | null;
}

interface Props {
  rows: ShareRow[];
  from: string;
  to: string;
  onClose: () => void;
}

export default function PrintDoctorShare({ rows, from, to, onClose }: Props) {
  useEffect(() => {
    const timer = setTimeout(() => window.print(), 300);
    return () => clearTimeout(timer);
  }, []);

  const totals = rows.reduce(
    (acc, r) => ({
      gross: acc.gross + r.grossBilled,
      share: acc.share + r.doctorShare,
      tds: acc.tds + r.tdsAmount,
      net: acc.net + r.netPayable,
      paid: acc.paid + r.settledTotal,
      outstanding: acc.outstanding + r.outstanding,
    }),
    { gross: 0, share: 0, tds: 0, net: 0, paid: 0, outstanding: 0 },
  );

  return (
    <div className="print-a4 bg-white">
      <div className="flex justify-between items-start mb-4">
        <div>
          <div style={{ fontSize: 18, fontWeight: 800, color: "#1d4ed8" }}>{LAB}</div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>DOCTOR SHARE STATEMENT</div>
          <div style={{ fontSize: 11, color: "#64748b" }}>
            Period: {fmtDate(from)} to {fmtDate(to)}
          </div>
        </div>
        <div style={{ fontSize: 10, textAlign: "right", color: "#64748b" }}>
          Generated {fmtDate(new Date().toISOString())}
        </div>
      </div>

      <table className="report-table">
        <thead>
          <tr>
            <th>Doctor</th>
            <th style={{ textAlign: "right" }}>Visits</th>
            <th style={{ textAlign: "right" }}>Gross Billed</th>
            <th style={{ textAlign: "right" }}>Doctor Share</th>
            <th style={{ textAlign: "right" }}>TDS</th>
            <th style={{ textAlign: "right" }}>Net Payable</th>
            <th style={{ textAlign: "right" }}>Settled</th>
            <th style={{ textAlign: "right" }}>Outstanding</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.doctorId}>
              <td>
                {r.doctorName}
                {r.qualification ? <span style={{ color: "#64748b" }}> ({r.qualification})</span> : null}
              </td>
              <td style={{ textAlign: "right" }}>{r.visitCount}</td>
              <td style={{ textAlign: "right" }}>{r.grossBilled.toLocaleString("en-IN")}</td>
              <td style={{ textAlign: "right" }}>{r.doctorShare.toLocaleString("en-IN")}</td>
              <td style={{ textAlign: "right" }}>{r.tdsAmount.toLocaleString("en-IN")}</td>
              <td style={{ textAlign: "right", fontWeight: 600 }}>{r.netPayable.toLocaleString("en-IN")}</td>
              <td style={{ textAlign: "right" }}>{r.settledTotal.toLocaleString("en-IN")}</td>
              <td style={{ textAlign: "right", color: r.outstanding > 0 ? "#dc2626" : undefined, fontWeight: 600 }}>
                {r.outstanding.toLocaleString("en-IN")}
              </td>
            </tr>
          ))}
          <tr style={{ fontWeight: 700, background: "#f1f5f9" }}>
            <td>Total</td>
            <td />
            <td style={{ textAlign: "right" }}>{totals.gross.toLocaleString("en-IN")}</td>
            <td style={{ textAlign: "right" }}>{totals.share.toLocaleString("en-IN")}</td>
            <td style={{ textAlign: "right" }}>{totals.tds.toLocaleString("en-IN")}</td>
            <td style={{ textAlign: "right" }}>{totals.net.toLocaleString("en-IN")}</td>
            <td style={{ textAlign: "right" }}>{totals.paid.toLocaleString("en-IN")}</td>
            <td style={{ textAlign: "right" }}>{totals.outstanding.toLocaleString("en-IN")}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ marginTop: 48, display: "flex", justifyContent: "space-between", fontSize: 11 }}>
        <div>Accounts Signature</div>
        <div>Doctor Signature</div>
      </div>

      <button onClick={onClose} className="btn-secondary no-print mt-4">
        Close
      </button>
    </div>
  );
}
