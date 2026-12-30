"use client";
/**
 * /reports/print/[id]?testIds=a,b,c&format=standard
 *
 * Dedicated print-only page — NO sidebar, NO navbar, NO backdrop.
 * Renders the lab report pages directly and triggers window.print().
 * The browser prints exactly what it sees; no CSS visibility hacks needed.
 */
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import PrintReport from "@/components/print/PrintReport";

interface PrintPayload { visit: any; qrDataUrl?: string; format: string }

export default function ReportPrintPage() {
  const params      = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const visitId     = params?.id ?? "";
  const rawIds      = searchParams?.get("testIds") ?? "";
  const format      = (searchParams?.get("format") ?? "standard") as "standard" | "compact" | "letterhead";

  const [payload, setPayload]   = useState<PrintPayload | null>(null);
  const [error,   setError]     = useState("");

  useEffect(() => {
    if (!visitId) return;
    const testIds = rawIds ? rawIds.split(",").filter(Boolean) : undefined;

    fetch("/api/reports/print", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitId, testIds, format, action: "print" }),
    })
      .then(async (res) => {
        const text = await res.text();
        const data = text ? JSON.parse(text) : null;
        if (!res.ok) throw new Error(data?.error?.message || `Error ${res.status}`);
        setPayload(data);
      })
      .catch((e) => setError((e as Error).message));
  }, [visitId, rawIds, format]);

  // Page is styled purely via globals.css .report-page rules — no extra wrapper.
  if (error) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", fontFamily: "Arial, sans-serif" }}>
      <div style={{ textAlign: "center", color: "#dc2626", padding: 32 }}>
        <div style={{ fontSize: 32, marginBottom: 12 }}>⚠️</div>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>Could not load report</div>
        <div style={{ fontSize: 13, color: "#64748b" }}>{error}</div>
      </div>
    </div>
  );

  if (!payload) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", fontFamily: "Arial, sans-serif", color: "#64748b" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 36, marginBottom: 12 }}>🧪</div>
        <div>Preparing report…</div>
      </div>
    </div>
  );

  return (
    <PrintReport
      visit={payload.visit}
      selectedTestIds={
        rawIds
          ? rawIds.split(",").filter(Boolean)
          : (payload.visit?.tests ?? []).map((t: any) => t._id)
      }
      reportFormat={format}
      qrDataUrl={payload.qrDataUrl}
      onClose={() => window.close()}
    />
  );
}
