import { format } from "date-fns";

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "same-origin",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message || `Request failed (${res.status})`);
  return data as T;
}

export const inr = (n?: number | null) =>
  `₹${(n ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export const fmtDateTime = (s?: string | null) =>
  s ? format(new Date(s), "dd/MM/yyyy HH:mm") : "";

export const fmtDate = (s?: string | null) => (s ? format(new Date(s), "dd/MM/yyyy") : "");

export const todayISO = () => format(new Date(), "yyyy-MM-dd");
export const daysAgoISO = (n: number) => format(new Date(Date.now() - n * 86400000), "yyyy-MM-dd");
