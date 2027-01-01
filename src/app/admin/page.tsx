"use client";
import { useCallback, useEffect, useState } from "react";
import Shell from "@/components/layout/Shell";
import Modal from "@/components/ui/Modal";
import { api, inr } from "@/lib/client";
import { invalidate } from "@/lib/masterCache";

/* ── Types ────────────────────────────────────────────────────────────────── */
/** Editing shape: ranges/options/normals are strings in the form, arrays in DB. */
interface ParamRow {
  _id?: string;
  name: string;
  unit: string;
  refRangeLow: string;      // "" | numeric string
  refRangeHigh: string;      // "" | numeric string
  refRangeText: string;      // qualitative range text, e.g. "Negative"
  method: string;            // "Diazo", "Calculated", …
  machine: string;           // "Urine Analyzer (URI-PLUS600)", …
  resultType: "number" | "select" | "text";
  options: string;           // comma-separated allowed values for select
  normalValues: string;      // comma-separated values considered normal
  calculated: boolean;       // auto-computed read-only field
}
interface ParamDoc {
  _id?: string;
  name: string;
  unit?: string | null;
  refRangeLow?: number | null;
  refRangeHigh?: number | null;
  refRangeText?: string | null;
  method?: string | null;
  machine?: string | null;
  resultType?: string | null;
  options?: string[] | null;
  normalValues?: string[] | null;
  calculated?: boolean | null;
}
interface TestDoc {
  _id: string; code: string; name: string; category: string; price: number;
  turnaroundHours?: number; interpretation?: string; method?: string;
  active?: boolean; parameters: ParamDoc[];
}
interface DoctorDoc { _id: string; name: string; qualification?: string; phone?: string; shareType: string; shareValue: number; tdsPercent: number; active?: boolean }
interface UserDoc { _id: string; name: string; username: string; role: string; active?: boolean }

/* ── Form defaults ────────────────────────────────────────────────────────── */
const emptyParam = (): ParamRow => ({
  name: "", unit: "",
  refRangeLow: "", refRangeHigh: "", refRangeText: "",
  method: "", machine: "",
  resultType: "number",
  options: "", normalValues: "",
  calculated: false,
});
const emptyTest = (): TestDoc => ({
  _id: "", code: "", name: "", category: "General", price: 0, turnaroundHours: 24,
  interpretation: "", method: "", parameters: [],
} as unknown as TestDoc);
const emptyDoctor = (): DoctorDoc => ({ _id: "", name: "", qualification: "", phone: "", shareType: "percent", shareValue: 0, tdsPercent: 0 });
const emptyUser = (): UserDoc & { password: string } => ({ _id: "", name: "", username: "", role: "receptionist", active: true, password: "" });

/** DB parameter doc → editable form row (round-trips every field). */
function toParamRow(p: ParamDoc): ParamRow {
  return {
    _id: p._id,
    name: p.name ?? "",
    unit: p.unit ?? "",
    refRangeLow:  p.refRangeLow  == null ? "" : String(p.refRangeLow),
    refRangeHigh: p.refRangeHigh == null ? "" : String(p.refRangeHigh),
    refRangeText: p.refRangeText ?? "",
    method: p.method ?? "",
    machine: p.machine ?? "",
    resultType: (p.resultType === "select" || p.resultType === "text") ? p.resultType : "number",
    options: (p.options ?? []).join(", "),
    normalValues: (p.normalValues ?? []).join(", "),
    calculated: !!p.calculated,
  };
}

/** Split a comma-separated input into a clean string array. */
function csvToArray(s: string): string[] {
  return s.split(",").map(x => x.trim()).filter(Boolean);
}

/* ── Component ────────────────────────────────────────────────────────────── */
export default function AdminPage() {
  const [tab, setTab] = useState<"tests" | "doctors" | "users">("tests");
  const [tests, setTests] = useState<TestDoc[]>([]);
  const [doctors, setDoctors] = useState<DoctorDoc[]>([]);
  const [users, setUsers] = useState<UserDoc[]>([]);
  const [error, setError] = useState("");

  const [testForm, setTestForm] = useState<TestDoc | null>(null);
  const [paramRows, setParamRows] = useState<ParamRow[]>([]);
  const [doctorForm, setDoctorForm] = useState<DoctorDoc | null>(null);
  const [userForm, setUserForm] = useState<(UserDoc & { password: string }) | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [t, d, u] = await Promise.all([
        api<TestDoc[]>("/api/tests"),
        api<DoctorDoc[]>("/api/doctors"),
        api<UserDoc[]>("/api/users").catch(() => [] as UserDoc[]),
      ]);
      setTests(t); setDoctors(d); setUsers(u);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  /* ── Test editor ─────────────────────────────────────────────────────────── */
  function openTestNew() {
    setTestForm(emptyTest());
    setParamRows([emptyParam()]);
  }
  function openTestEdit(t: TestDoc) {
    setTestForm({ ...t });
    setParamRows((t.parameters ?? []).map(toParamRow));
  }
  function setParamField(i: number, patch: Partial<ParamRow>) {
    setParamRows(rows => rows.map((r, ri) => (ri === i ? { ...r, ...patch } : r)));
  }

  async function saveTest() {
    if (!testForm) return;
    try {
      const body = {
        code: testForm.code, name: testForm.name, category: testForm.category,
        price: Number(testForm.price) || 0, turnaroundHours: Number(testForm.turnaroundHours) || 24,
        interpretation: testForm.interpretation || undefined,
        method: testForm.method || undefined,
        parameters: paramRows
          .filter(p => p.name.trim())
          .map(p => ({
            name: p.name.trim(),
            unit: p.unit || null,
            refRangeLow:  p.refRangeLow  === "" ? null : Number(p.refRangeLow),
            refRangeHigh: p.refRangeHigh === "" ? null : Number(p.refRangeHigh),
            refRangeText: p.refRangeText || null,
            method: p.method || null,
            machine: p.machine || null,
            resultType: p.resultType,
            options: csvToArray(p.options),
            normalValues: csvToArray(p.normalValues),
            calculated: p.calculated === true,
          })),
      };
      if (testForm._id) await api(`/api/tests/${testForm._id}`, { method: "PATCH", body: JSON.stringify(body) });
      else await api("/api/tests", { method: "POST", body: JSON.stringify(body) });
      setTestForm(null);
      invalidate("tests");
      await loadAll();
    } catch (e) { setError((e as Error).message); }
  }

  async function saveDoctor() {
    if (!doctorForm) return;
    try {
      const body = {
        name: doctorForm.name, qualification: doctorForm.qualification || undefined, phone: doctorForm.phone || undefined,
        shareType: doctorForm.shareType, shareValue: Number(doctorForm.shareValue) || 0, tdsPercent: Number(doctorForm.tdsPercent) || 0,
      };
      if (doctorForm._id) await api(`/api/doctors/${doctorForm._id}`, { method: "PATCH", body: JSON.stringify(body) });
      else await api("/api/doctors", { method: "POST", body: JSON.stringify(body) });
      setDoctorForm(null);
      invalidate("doctors");
      await loadAll();
    } catch (e) { setError((e as Error).message); }
  }

  async function saveUser() {
    if (!userForm) return;
    try {
      const body: Record<string, unknown> = { name: userForm.name, role: userForm.role };
      if (userForm.password) body.password = userForm.password;
      if (userForm._id) await api(`/api/users/${userForm._id}`, { method: "PATCH", body: JSON.stringify(body) });
      else await api("/api/users", { method: "POST", body: JSON.stringify({ ...body, username: userForm.username, password: userForm.password }) });
      setUserForm(null);
      await loadAll();
    } catch (e) { setError((e as Error).message); }
  }

  async function deactivate(kind: "tests" | "doctors" | "users", id: string, label: string) {
    if (!window.confirm(`Deactivate "${label}"? Existing visits keep their stored snapshots; the entry disappears from new-billing dropdowns.`)) return;
    try {
      await api(`/api/${kind}/${id}`, { method: "DELETE" });
      await loadAll();
    } catch (e) { setError((e as Error).message); }
  }

  async function deleteTestPermanently(id: string, name: string) {
    if (!window.confirm(
      `Delete test "${name}" permanently?\n\nThis removes it from new billing. Existing patient visits keep their stored snapshots, so historical reports are NOT affected.`
    )) return;
    try {
      await api(`/api/tests/${id}`, { method: "DELETE", body: JSON.stringify({ permanent: true }) });
      invalidate("tests");
      await loadAll();
    } catch (e) { setError((e as Error).message); }
  }

  /* ── Render ─────────────────────────────────────────────────────────────── */
  return (
    <Shell>
      <div className="flex h-full flex-col overflow-hidden">
        <div className="flex items-center gap-1 px-3 py-1.5 border-b bg-white" style={{ borderColor: "var(--border-light)" }}>
          {(["tests", "doctors", "users"] as const).map(t => (
            <button key={t} className={tab === t ? "btn-primary" : "btn-secondary"} style={{ textTransform: "capitalize" }} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
          <div className="flex-1" />
          {tab === "tests"    && <button className="btn-primary" onClick={openTestNew}>+ New Test</button>}
          {tab === "doctors" && <button className="btn-primary" onClick={() => setDoctorForm(emptyDoctor())}>+ New Doctor</button>}
          {tab === "users"   && <button className="btn-primary" onClick={() => setUserForm(emptyUser())}>+ New User</button>}
        </div>

        {error && <div className="m-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5">{error}</div>}

        <div className="flex-1 overflow-auto bg-white">
          {tab === "tests" && (
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Code</th><th>Name</th><th>Department</th>
                  <th style={{ textAlign: "right" }}>Price</th>
                  <th style={{ textAlign: "right" }}>Params</th>
                  <th style={{ textAlign: "right" }}>Selects</th>
                  <th style={{ textAlign: "right" }}>Calculated</th>
                  <th>TAT (h)</th><th>Active</th><th />
                </tr>
              </thead>
              <tbody>
                {tests.map(t => {
                  const params = t.parameters ?? [];
                  const selects = params.filter(p => p.resultType === "select").length;
                  const calcCount = params.filter(p => p.calculated).length;
                  return (
                    <tr key={t._id} onDoubleClick={() => openTestEdit(t)}>
                      <td className="font-semibold">{t.code}</td>
                      <td>{t.name}</td>
                      <td className="text-slate-500">{t.category}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{inr(t.price)}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{params.length}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{selects}</td>
                      <td className="tabular" style={{ textAlign: "right" }}>{calcCount}</td>
                      <td className="tabular text-slate-500">{t.turnaroundHours}</td>
                      <td>{t.active === false ? "No" : "Yes"}</td>
                      <td className="text-right">
                        <button className="btn-secondary" style={{ height: 24 }} onClick={() => openTestEdit(t)}>Edit</button>
                        <button className="btn-danger" style={{ height: 24, marginLeft: 6 }} onClick={() => deleteTestPermanently(t._id, t.name)}>Delete</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {tab === "doctors" && (
            <table className="erp-table">
              <thead>
                <tr><th>Name</th><th>Qualification</th><th>Phone</th><th>Share Rule</th><th style={{ textAlign: "right" }}>TDS %</th><th>Active</th><th /></tr>
              </thead>
              <tbody>
                {doctors.map(d => (
                  <tr key={d._id} onDoubleClick={() => setDoctorForm({ ...d })}>
                    <td className="font-semibold">{d.name}</td>
                    <td className="text-slate-500">{d.qualification}</td>
                    <td className="tabular text-slate-500">{d.phone}</td>
                    <td>{d.shareType === "percent" ? `${d.shareValue}% of billed` : `₹${d.shareValue} per visit`}</td>
                    <td className="tabular" style={{ textAlign: "right" }}>{d.tdsPercent}</td>
                    <td>{d.active === false ? "No" : "Yes"}</td>
                    <td className="text-right">
                      <button className="btn-secondary" style={{ height: 24 }} onClick={() => setDoctorForm({ ...d })}>Edit</button>
                      <button className="btn-danger" style={{ height: 24, marginLeft: 6 }} onClick={() => deactivate("doctors", d._id, d.name)}>Deactivate</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "users" && (
            <table className="erp-table">
              <thead>
                <tr><th>Name</th><th>Username</th><th>Role</th><th>Active</th><th /></tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u._id} onDoubleClick={() => setUserForm({ ...u, password: "" })}>
                    <td className="font-semibold">{u.name}</td>
                    <td>{u.username}</td>
                    <td className="capitalize text-slate-500">{u.role}</td>
                    <td>{u.active === false ? "No" : "Yes"}</td>
                    <td className="text-right">
                      <button className="btn-secondary" style={{ height: 24 }} onClick={() => setUserForm({ ...u, password: "" })}>Edit</button>
                      <button className="btn-danger" style={{ height: 24, marginLeft: 6 }} onClick={() => deactivate("users", u._id, u.username)}>Deactivate</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* ── Test editor ─────────────────────────────────────────────────────── */}
      <Modal open={!!testForm} onClose={() => setTestForm(null)} title={testForm?._id ? "Edit Test" : "New Test"} width={1080}>
        {testForm && (
          <div className="flex flex-col gap-2.5 text-xs">
            <div className="grid grid-cols-6 gap-2">
              <div><label className="erp-label">Code *</label><input className="erp-input" disabled={!!testForm._id} value={testForm.code} onChange={e => setTestForm({ ...testForm, code: e.target.value })} /></div>
              <div className="col-span-2"><label className="erp-label">Name *</label><input className="erp-input" value={testForm.name} onChange={e => setTestForm({ ...testForm, name: e.target.value })} /></div>
              <div><label className="erp-label">Department</label><input className="erp-input" value={testForm.category} onChange={e => setTestForm({ ...testForm, category: e.target.value })} /></div>
              <div><label className="erp-label">Price (₹) *</label><input className="erp-input" type="number" value={testForm.price} onChange={e => setTestForm({ ...testForm, price: Number(e.target.value) })} /></div>
              <div><label className="erp-label">TAT (hours)</label><input className="erp-input" type="number" value={testForm.turnaroundHours ?? 24} onChange={e => setTestForm({ ...testForm, turnaroundHours: Number(e.target.value) })} /></div>
              <div className="col-span-3"><label className="erp-label">Panel Method (printed inside interpretation)</label><input className="erp-input" value={testForm.method ?? ""} onChange={e => setTestForm({ ...testForm, method: e.target.value })} /></div>
              <div className="col-span-3"><label className="erp-label">Interpretation text (printed under this test)</label><textarea className="erp-input" style={{ height: 48 }} value={testForm.interpretation ?? ""} onChange={e => setTestForm({ ...testForm, interpretation: e.target.value })} /></div>
            </div>

            <div className="section-header" style={{ borderRadius: 4 }}>Parameters</div>
            <div className="text-2xs text-slate-500">
              Type <b>number</b> = numeric input with Low/High flags · <b>select</b> = dropdown (fill Options + Normal values, comma-separated) · <b>text</b> = free text or a section heading (leave range/blank to render as heading) · tick <b>Calc</b> for auto-computed read-only fields.
            </div>

            <div className="overflow-auto" style={{ maxHeight: 380 }}>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Parameter</th>
                    <th style={{ width: 70 }}>Type</th>
                    <th style={{ width: 160 }}>Options (CSV)</th>
                    <th style={{ width: 140 }}>Normal (CSV)</th>
                    <th style={{ width: 60 }}>Unit</th>
                    <th style={{ width: 60 }}>Low</th>
                    <th style={{ width: 60 }}>High</th>
                    <th style={{ width: 110 }}>Text Range</th>
                    <th style={{ width: 130 }}>Method</th>
                    <th style={{ width: 130 }}>Machine</th>
                    <th style={{ width: 44 }}>Calc</th>
                    <th style={{ width: 30 }} />
                  </tr>
                </thead>
                <tbody>
                  {paramRows.map((p, i) => (
                    <tr key={i}>
                      <td><input className="erp-input" value={p.name} onChange={e => setParamField(i, { name: e.target.value })} /></td>
                      <td>
                        <select className="erp-select" value={p.resultType} onChange={e => setParamField(i, { resultType: e.target.value as ParamRow["resultType"] })}>
                          <option value="number">number</option>
                          <option value="select">select</option>
                          <option value="text">text</option>
                        </select>
                      </td>
                      <td><input className="erp-input" placeholder="Negative, Positive, Trace" value={p.options} disabled={p.resultType !== "select"} onChange={e => setParamField(i, { options: e.target.value })} /></td>
                      <td><input className="erp-input" placeholder="Negative" value={p.normalValues} onChange={e => setParamField(i, { normalValues: e.target.value })} /></td>
                      <td><input className="erp-input" value={p.unit} onChange={e => setParamField(i, { unit: e.target.value })} /></td>
                      <td><input className="erp-input tabular" type="number" step="any" value={p.refRangeLow} onChange={e => setParamField(i, { refRangeLow: e.target.value })} /></td>
                      <td><input className="erp-input tabular" type="number" step="any" value={p.refRangeHigh} onChange={e => setParamField(i, { refRangeHigh: e.target.value })} /></td>
                      <td><input className="erp-input" placeholder="e.g. Pale Yellow" value={p.refRangeText} onChange={e => setParamField(i, { refRangeText: e.target.value })} /></td>
                      <td><input className="erp-input" placeholder="e.g. Diazo" value={p.method} onChange={e => setParamField(i, { method: e.target.value })} /></td>
                      <td><input className="erp-input" placeholder="e.g. URI-PLUS600" value={p.machine} onChange={e => setParamField(i, { machine: e.target.value })} /></td>
                      <td><input type="checkbox" checked={p.calculated} onChange={e => setParamField(i, { calculated: e.target.checked })} /></td>
                      <td><button className="btn-danger" style={{ height: 24 }} onClick={() => setParamRows(rows => rows.filter((_, ri) => ri !== i))}>✕</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-between">
              <button className="btn-secondary" onClick={() => setParamRows(rows => [...rows, emptyParam()])}>+ Parameter</button>
              <div className="flex gap-2">
                <button className="btn-secondary" onClick={() => setTestForm(null)}>Cancel</button>
                <button className="btn-primary" onClick={saveTest}>Save Test</button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Doctor editor ────────────────────────────────────────────────────── */}
      <Modal open={!!doctorForm} onClose={() => setDoctorForm(null)} title={doctorForm?._id ? "Edit Doctor" : "New Doctor"} width={480}>
        {doctorForm && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="col-span-2"><label className="erp-label">Name *</label><input className="erp-input" value={doctorForm.name} onChange={e => setDoctorForm({ ...doctorForm, name: e.target.value })} /></div>
            <div><label className="erp-label">Qualification</label><input className="erp-input" value={doctorForm.qualification ?? ""} onChange={e => setDoctorForm({ ...doctorForm, qualification: e.target.value })} /></div>
            <div><label className="erp-label">Phone</label><input className="erp-input" value={doctorForm.phone ?? ""} onChange={e => setDoctorForm({ ...doctorForm, phone: e.target.value })} /></div>
            <div>
              <label className="erp-label">Share Type</label>
              <select className="erp-select" value={doctorForm.shareType} onChange={e => setDoctorForm({ ...doctorForm, shareType: e.target.value })}>
                <option value="percent">Percent of billed</option>
                <option value="flat">Flat per visit</option>
              </select>
            </div>
            <div><label className="erp-label">Share Value</label><input className="erp-input" type="number" value={doctorForm.shareValue} onChange={e => setDoctorForm({ ...doctorForm, shareValue: Number(e.target.value) })} /></div>
            <div><label className="erp-label">TDS %</label><input className="erp-input" type="number" value={doctorForm.tdsPercent} onChange={e => setDoctorForm({ ...doctorForm, tdsPercent: Number(e.target.value) })} /></div>
            <div className="col-span-2 flex justify-between mt-2">
              <button className="btn-danger" onClick={() => { deactivate("doctors", doctorForm._id, doctorForm.name); setDoctorForm(null); }}>Deactivate</button>
              <div className="flex gap-2">
                <button className="btn-secondary" onClick={() => setDoctorForm(null)}>Cancel</button>
                <button className="btn-primary" onClick={saveDoctor}>Save Doctor</button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ── User editor ─────────────────────────────────────────────────────── */}
      <Modal open={!!userForm} onClose={() => setUserForm(null)} title={userForm?._id ? "Edit User" : "New User"} width={440}>
        {userForm && (
          <div className="flex flex-col gap-2 text-xs">
            <div><label className="erp-label">Name *</label><input className="erp-input" value={userForm.name} onChange={e => setUserForm({ ...userForm, name: e.target.value })} /></div>
            <div><label className="erp-label">Username *</label><input className="erp-input" disabled={!!userForm._id} value={userForm.username} onChange={e => setUserForm({ ...userForm, username: e.target.value })} /></div>
            <div>
              <label className="erp-label">Role *</label>
              <select className="erp-select" value={userForm.role} onChange={e => setUserForm({ ...userForm, role: e.target.value })}>
                {["admin", "receptionist"].map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div><label className="erp-label">{userForm._id ? "New password (leave blank to keep)" : "Password *"}</label><input className="erp-input" type="password" value={userForm.password} onChange={e => setUserForm({ ...userForm, password: e.target.value })} /></div>
            <div className="flex justify-between mt-2">
              {userForm._id && <button className="btn-danger" onClick={() => { deactivate("users", userForm._id, userForm.username); setUserForm(null); }}>Deactivate</button>}
              <div className="flex gap-2 ml-auto">
                <button className="btn-secondary" onClick={() => setUserForm(null)}>Cancel</button>
                <button className="btn-primary" onClick={saveUser}>Save User</button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </Shell>
  );
}
