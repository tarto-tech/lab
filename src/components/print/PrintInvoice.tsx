'use client';
import { useEffect, useRef } from 'react';
import { format } from 'date-fns';
const LAB = process.env.NEXT_PUBLIC_LAB_NAME || 'Sri Siddeshwara Diagnostic';

interface Visit {
  invoiceNo: string;
  mrn: string;
  qrDataUrl?: string;
  patientSnapshot: { name: string; age: number; ageUnit: string; gender: string; mobile: string; address?: string };
  doctorSnapshot: { name: string };
  tests: Array<{ testSnapshot: { name: string; price: number } }>;
  subtotal: number;
  discount: number;
  netTotal: number;
  amountPaid: number;
  amountDue: number;
  paymentStatus: string;
  payments: Array<{ amount: number; mode: string }>;
  createdAt: string;
}

interface Props {
  visit: Visit;
  format80mm?: boolean;
  onClose: () => void;
}

export default function PrintInvoice({ visit, format80mm, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => window.print(), 300);
    return () => clearTimeout(timer);
  }, []);

  const dt = format(new Date(visit.createdAt), 'dd/MM/yyyy HH:mm');

  if (format80mm) {
    return (
      <div ref={ref} className="print-80mm print-only" style={{ fontFamily: 'monospace' }}>
        <div className="inv-header">
          <div style={{ fontWeight: 700, fontSize: "11px" }}>{LAB}</div>
          <div className="inv-divider" />
          <div style={{ fontSize: '9px' }}>Invoice: {visit.invoiceNo}</div>
          <div style={{ fontSize: '9px' }}>{dt}</div>
        </div>
        <div className="inv-divider" />
        <div style={{ fontSize: '9px' }}>
          <div><b>Patient:</b> {visit.patientSnapshot.name}</div>
          <div><b>MRN:</b> {visit.mrn} | <b>Age:</b> {visit.patientSnapshot.age}{visit.patientSnapshot.ageUnit[0]}</div>
          <div><b>Mobile:</b> {visit.patientSnapshot.mobile}</div>
          <div><b>Ref. Dr:</b> {visit.doctorSnapshot.name}</div>
        </div>
        <div className="inv-divider" />
        <table>
          <tbody>
            {visit.tests.map((t, i) => (
              <tr key={i}>
                <td style={{ width: '70%' }}>{t.testSnapshot.name}</td>
                <td style={{ textAlign: 'right' }}>₹{t.testSnapshot.price}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="inv-divider" />
        <table>
          <tbody>
            <tr><td>Subtotal</td><td style={{ textAlign: 'right' }}>₹{visit.subtotal}</td></tr>
            {visit.discount > 0 && <tr><td>Discount</td><td style={{ textAlign: 'right' }}>-₹{visit.discount}</td></tr>}
            <tr><td><b>Net Total</b></td><td style={{ textAlign: 'right' }}><b>₹{visit.netTotal}</b></td></tr>
            <tr><td>Paid</td><td style={{ textAlign: 'right' }}>₹{visit.amountPaid}</td></tr>
            {visit.amountDue > 0 && <tr><td><b>Due</b></td><td style={{ textAlign: 'right' }}><b>₹{visit.amountDue}</b></td></tr>}
          </tbody>
        </table>
        {visit.qrDataUrl && (
          <>
            <div className="inv-divider" />
            <div style={{ textAlign: 'center' }}>
              <img src={visit.qrDataUrl} alt="QR" style={{ width: '20mm', height: '20mm' }} />
              <div style={{ fontSize: '7px' }}>Scan for report</div>
            </div>
          </>
        )}
        <div className="inv-divider" />
        <div style={{ textAlign: 'center', fontSize: '8px' }}>Thank you!</div>
        <button onClick={onClose} className="btn-secondary no-print mt-2 w-full">Close</button>
      </div>
    );
  }

  return (
    <div ref={ref} className="print-a4 print-only bg-white">
      {/* Header */}
      <div className="flex justify-between items-start mb-6">
        <div>
          <div style={{ fontSize: "20px", fontWeight: 700, color: "#1d4ed8" }}>{LAB}</div>
        </div>
        <div style={{ textAlign: 'right', fontSize: '11px' }}>
          <div style={{ fontWeight: 700, fontSize: '14px' }}>INVOICE</div>
          <div>{visit.invoiceNo}</div>
          <div>{dt}</div>
        </div>
      </div>

      {/* Patient info */}
      <div className="grid grid-cols-2 gap-4 mb-4 p-3 rounded" style={{ background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '11px' }}>
        <div>
          <div><b>Patient:</b> {visit.patientSnapshot.name}</div>
          <div><b>MRN:</b> {visit.mrn}</div>
          <div><b>Age/Gender:</b> {visit.patientSnapshot.age} {visit.patientSnapshot.ageUnit} / {visit.patientSnapshot.gender}</div>
          <div><b>Mobile:</b> {visit.patientSnapshot.mobile}</div>
          {visit.patientSnapshot.address && <div><b>Address:</b> {visit.patientSnapshot.address}</div>}
        </div>
        <div>
          <div><b>Ref. Doctor:</b> {visit.doctorSnapshot.name}</div>
          <div><b>Payment Status:</b> <span style={{ textTransform: 'capitalize' }}>{visit.paymentStatus}</span></div>
        </div>
      </div>

      {/* Tests */}
      <table className="report-table mb-4">
        <thead>
          <tr>
            <th style={{ width: '40px' }}>#</th>
            <th>Test Name</th>
            <th style={{ textAlign: 'right' }}>Price (₹)</th>
          </tr>
        </thead>
        <tbody>
          {visit.tests.map((t, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{t.testSnapshot.name}</td>
              <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>₹{t.testSnapshot.price.toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals */}
      <div className="flex justify-end mb-4">
        <table style={{ fontSize: '11px', minWidth: '200px' }}>
          <tbody>
            <tr><td className="pr-4 py-0.5">Subtotal</td><td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>₹{visit.subtotal.toLocaleString()}</td></tr>
            {visit.discount > 0 && <tr><td className="pr-4 py-0.5">Discount</td><td style={{ textAlign: 'right' }}>-₹{visit.discount.toLocaleString()}</td></tr>}
            <tr style={{ fontWeight: 700, borderTop: '1px solid #cbd5e1' }}>
              <td className="pr-4 py-0.5">Net Total</td>
              <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>₹{visit.netTotal.toLocaleString()}</td>
            </tr>
            <tr><td className="pr-4 py-0.5">Amount Paid</td><td style={{ textAlign: 'right' }}>₹{visit.amountPaid.toLocaleString()}</td></tr>
            {visit.amountDue > 0 && (
              <tr style={{ color: '#dc2626', fontWeight: 600 }}>
                <td className="pr-4 py-0.5">Amount Due</td>
                <td style={{ textAlign: 'right' }}>₹{visit.amountDue.toLocaleString()}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Payment modes */}
      <div style={{ fontSize: '10px', color: '#64748b', marginBottom: '12px' }}>
        <b>Payment:</b> {visit.payments.map(p => `₹${p.amount} (${p.mode})`).join(', ')}
      </div>

      {/* QR */}
      {visit.qrDataUrl && (
        <div className="flex items-center gap-4 p-3 rounded" style={{ border: '1px solid #e2e8f0', fontSize: '10px' }}>
          <img src={visit.qrDataUrl} alt="QR Code" style={{ width: '60px', height: '60px' }} />
          <div>
            <div style={{ fontWeight: 600 }}>Scan to view your report online</div>
            <div style={{ color: '#64748b' }}>Results will be available once verified by the lab</div>
          </div>
        </div>
      )}

      <button onClick={onClose} className="btn-secondary no-print mt-4">Close</button>
    </div>
  );
}
