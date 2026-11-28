import { useEffect, useState } from "react";
import AdminHeader, { AdminAccessMessage } from "../components/AdminHeader.jsx";
import Icon from "../components/Icon.jsx";
import { activityLabel } from "../data/activityLogApi.js";
import { fetchUser, fetchUsers, setUserActive } from "../data/adminApi.js";
import { loadCustomer } from "../data/customerAccount.js";

const PAGE_SIZE = 20;
const roles = [["", "All roles"], ["customer", "Customers"], ["owner", "Shop owners"], ["shop_owner", "Shop owners (legacy)"], ["admin", "Administrators"]];
const statusOptions = [["", "Any status"], ["active", "Active"], ["inactive", "Deactivated"]];
const roleLabels = { customer: "Customer", owner: "Shop owner", shop_owner: "Shop owner", admin: "Administrator" };
const inputClass = "rounded-lg border-2 border-[#d6dfea] bg-white px-3 py-2 text-sm outline-none focus:border-[#315b82]";

function formatDate(value) {
  return value ? new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
}

// Administrator user management (GET/PATCH /api/admin/users).
export default function AdminUsersPage() {
  const [searchText, setSearchText] = useState("");
  const [filters, setFilters] = useState({ search: "", role: "", status: "" });
  const [page, setPage] = useState(1);
  const [reloadCount, setReloadCount] = useState(0);
  const [result, setResult] = useState({ key: null, data: [], pagination: null, error: null });
  const [selectedId, setSelectedId] = useState(null);
  const key = JSON.stringify({ ...filters, page, reloadCount });
  const loading = result.key !== key;

  useEffect(() => {
    const controller = new AbortController();
    fetchUsers({ ...filters, page, limit: PAGE_SIZE }, controller.signal)
      .then((body) => setResult({ key, data: body.data, pagination: body.pagination, error: null }))
      .catch((error) => { if (error.name !== "AbortError") setResult({ key, data: [], pagination: null, error }); });
    return () => controller.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  function updateFilter(name, value) {
    setFilters((current) => ({ ...current, [name]: value }));
    setPage(1);
  }

  const { pagination, error } = result;

  return <div className="min-h-screen bg-[#f0f4f9] text-[#102847]">
    <AdminHeader />
    <main className="mx-auto max-w-[1200px] px-[18px] py-8 md:py-10">
      <p className="m-0 text-xs font-bold tracking-[.12em] text-[#315b82]">PLATFORM MANAGEMENT</p>
      <h1 className="mb-0 mt-2 text-3xl font-bold">Users</h1>
      <p className="mb-0 mt-2 text-sm text-slate-600">Find registered accounts, view their details, and deactivate accounts that misuse the platform.</p>

      <form role="search" onSubmit={(event) => { event.preventDefault(); updateFilter("search", searchText.trim()); }} className="mt-6 flex flex-wrap items-end gap-3 rounded-2xl border border-[#d6dfea] bg-white p-4">
        <label className="grid min-w-[240px] flex-1 gap-1 text-xs font-semibold text-slate-600">Search
          <input value={searchText} onChange={(event) => setSearchText(event.target.value)} maxLength={100} placeholder="Name, email or phone" className={inputClass} />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-slate-600">Role
          <select value={filters.role} onChange={(event) => updateFilter("role", event.target.value)} className={inputClass}>{roles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </label>
        <label className="grid gap-1 text-xs font-semibold text-slate-600">Status
          <select value={filters.status} onChange={(event) => updateFilter("status", event.target.value)} className={inputClass}>{statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </label>
        <button type="submit" className="min-h-10 rounded-lg bg-[#163f6b] px-4 text-sm font-semibold text-white">Search</button>
        {(filters.search || filters.role || filters.status) && <button type="button" onClick={() => { setSearchText(""); setFilters({ search: "", role: "", status: "" }); setPage(1); }} className="rounded-lg px-3 py-2 text-sm font-semibold text-[#315b82] hover:bg-[#f0f4f9]">Clear</button>}
      </form>

      <section className="mt-5 overflow-hidden rounded-2xl border border-[#d6dfea] bg-white">
        {error ? <AdminAccessMessage status={error.status} message={error.message} />
          : loading && !result.data.length ? <p role="status" className="m-0 px-5 py-12 text-center text-sm text-slate-500">Loading users…</p>
            : !result.data.length ? <div className="px-5 py-14 text-center"><span className="mx-auto grid size-12 place-items-center rounded-full bg-[#e7eef6] text-[#315b82]"><Icon name="user" size={22}/></span><h2 className="mb-0 mt-4 text-lg font-bold">No users found</h2><p className="mb-0 mt-2 text-sm text-slate-500">Try a different search or filter.</p></div>
              : <div className={`overflow-x-auto ${loading ? "opacity-60" : ""}`}><table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead className="bg-[#f8fafc] text-xs uppercase tracking-wide text-slate-500"><tr>
                  <th className="px-4 py-3 font-semibold">Name</th><th className="px-4 py-3 font-semibold">Contact</th><th className="px-4 py-3 font-semibold">Role</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 font-semibold">Joined</th><th className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody className="divide-y divide-[#eef2f7]">{result.data.map((user) => <UserRow key={user.id} user={user} open={selectedId === user.id} onToggle={() => setSelectedId(selectedId === user.id ? null : user.id)} onChanged={() => setReloadCount((count) => count + 1)} />)}</tbody>
              </table></div>}
        {pagination && pagination.total > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e8edf3] px-4 py-3 text-sm">
          <span className="text-slate-500">Page {pagination.page} of {Math.max(pagination.totalPages, 1)} · {pagination.total} user{pagination.total === 1 ? "" : "s"}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)} className="rounded-lg border-2 border-[#d6dfea] px-3 py-1.5 font-semibold disabled:opacity-40">Previous</button>
            <button type="button" disabled={page >= pagination.totalPages || loading} onClick={() => setPage((value) => value + 1)} className="rounded-lg border-2 border-[#d6dfea] px-3 py-1.5 font-semibold disabled:opacity-40">Next</button>
          </div>
        </div>}
      </section>
    </main>
  </div>;
}

function StatusBadge({ active }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${active ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{active ? "Active" : "Deactivated"}</span>;
}

function UserRow({ user, open, onToggle, onChanged }) {
  return <>
    <tr className="align-top">
      <td className="px-4 py-3"><b className="block">{user.name}</b><small className="text-slate-500">#{user.id}</small></td>
      <td className="px-4 py-3"><span className="block break-all">{user.email}</span><small className="text-slate-500">{user.phone || "No phone"}</small></td>
      <td className="px-4 py-3">{roleLabels[user.role] || user.role}</td>
      <td className="px-4 py-3"><StatusBadge active={user.isActive} /></td>
      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(user.createdAt)}</td>
      <td className="px-4 py-3 text-right"><button type="button" onClick={onToggle} aria-expanded={open} className="rounded-lg border-2 border-[#d6dfea] px-3 py-1.5 text-xs font-semibold text-[#315b82]">{open ? "Hide" : "View"}</button></td>
    </tr>
    {open && <tr><td colSpan={6} className="bg-[#f8fafc] px-4 py-4"><UserDetails id={user.id} onChanged={onChanged} /></td></tr>}
  </>;
}

function UserDetails({ id, onChanged }) {
  const [state, setState] = useState({ user: null, error: "" });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const isSelf = String(loadCustomer()?.id ?? "") === id;

  useEffect(() => {
    const controller = new AbortController();
    fetchUser(id, controller.signal)
      .then((user) => setState({ user, error: "" }))
      .catch((error) => { if (error.name !== "AbortError") setState({ user: null, error: error.message }); });
    return () => controller.abort();
  }, [id]);

  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      const result = await setUserActive(id, !state.user.isActive, reason);
      setState({ user: { ...state.user, ...result.data, activeSessions: result.data.isActive ? state.user.activeSessions : 0 }, error: "" });
      setMessage(result.message);
      setReason("");
      onChanged();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (state.error) return <p role="alert" className="m-0 text-sm text-red-800">{state.error}</p>;
  const { user } = state;
  if (!user) return <p role="status" className="m-0 text-sm text-slate-500">Loading details…</p>;

  return <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
    <div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
        <Detail label="Status" value={<StatusBadge active={user.isActive} />} />
        <Detail label="Role" value={roleLabels[user.role] || user.role} />
        <Detail label="Joined" value={formatDate(user.createdAt)} />
        <Detail label="Last updated" value={formatDate(user.updatedAt)} />
        {!user.isActive && <Detail label="Deactivated" value={formatDate(user.deactivatedAt)} />}
        <Detail label="Signed-in sessions" value={user.activeSessions} />
        <Detail label="Repair requests" value={user.repairRequestCount} />
        <Detail label="Shop" value={user.shopRegistration ? `${user.shopRegistration.name} (${user.shopRegistration.status})` : "None"} />
      </dl>
      <div className="mt-5 max-w-md">
        {isSelf ? <p className="m-0 text-xs text-slate-500">This is your own account. You cannot deactivate it.</p> : <>
          <label className="block text-xs font-semibold text-slate-600">Reason (optional, recorded in the activity log)
            <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} className={`mt-1 w-full ${inputClass}`} placeholder={user.isActive ? "e.g. Repeated fake bookings" : "e.g. Issue resolved"} />
          </label>
          <button type="button" disabled={busy} onClick={toggle} className={`mt-3 min-h-10 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-60 ${user.isActive ? "bg-red-700 hover:bg-red-800" : "bg-emerald-700 hover:bg-emerald-800"}`}>{busy ? "Saving…" : user.isActive ? "Deactivate account" : "Activate account"}</button>
          {user.isActive && <p className="mb-0 mt-2 text-xs text-slate-500">Deactivating logs the user out everywhere and stops them from logging in.</p>}
        </>}
        {message && <p role="status" className="mb-0 mt-3 text-sm font-semibold text-[#315b82]">{message}</p>}
      </div>
    </div>
    <div>
      <h3 className="m-0 text-sm font-bold">Recent activity</h3>
      {!user.recentActivity.length ? <p className="mb-0 mt-2 text-sm text-slate-500">No recorded activity.</p>
        : <ul className="mt-2 divide-y divide-[#e8edf3] text-sm">{user.recentActivity.map((entry) => <li key={entry.id} className="flex justify-between gap-3 py-2"><span>{activityLabel(entry.action)}</span><time className="whitespace-nowrap text-xs text-slate-500" dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time></li>)}</ul>}
    </div>
  </div>;
}

function Detail({ label, value }) {
  return <div><dt className="text-xs text-slate-500">{label}</dt><dd className="mb-0 mt-1 font-semibold">{value}</dd></div>;
}
