export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`badge-${status} inline-flex items-center px-2 py-0.5 rounded text-2xs font-semibold uppercase tracking-wide`}
      style={{ fontSize: '10px' }}>
      {status}
    </span>
  );
}

export function PaymentBadge({ status }: { status: string }) {
  const map: Record<string, string> = { paid: 'Paid', partial: 'Partial', due: 'Due', credit: 'Credit', refunded: 'Refunded' };
  return (
    <span className={`badge-${status} inline-flex items-center px-2 py-0.5 rounded text-2xs font-semibold`}
      style={{ fontSize: '10px' }}>
      {map[status] || status}
    </span>
  );
}

export function Legend() {
  const items = [
    { cls: 'badge-paid', label: 'Paid' },
    { cls: 'badge-partial', label: 'Partial' },
    { cls: 'badge-due', label: 'Due' },
    { cls: 'badge-refunded', label: 'Refunded' },
  ];
  return (
    <div className="flex items-center gap-3 px-3 py-1.5 border-b text-2xs" style={{ borderColor: 'var(--border-light)', fontSize: '10px' }}>
      <span className="text-slate-400 font-semibold uppercase tracking-wide">Legend:</span>
      {items.map(i => (
        <span key={i.label} className={`${i.cls} px-1.5 py-0.5 rounded font-semibold`}>{i.label}</span>
      ))}
    </div>
  );
}
