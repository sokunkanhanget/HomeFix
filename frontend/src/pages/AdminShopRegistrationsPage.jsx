import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AdminHeader, { AdminAccessMessage } from "../components/AdminHeader.jsx";
import Icon from "../components/Icon.jsx";
import { useShops } from "../context/ShopContext.jsx";
import { fetchShopRegistrations, reviewShopRegistration } from "../data/adminApi.js";

const filters = ["All", "Pending", "Approved", "Rejected"];
const statuses = ["pending", "approved", "rejected"];
const statusStyles = {
  pending: "bg-amber-50 text-amber-800",
  approved: "bg-emerald-50 text-emerald-800",
  rejected: "bg-red-50 text-red-800",
};

// Administrator review of shop registrations stored in the database
// (GET/PATCH /api/admin/shop-registrations). Approved shops appear in the
// public directory; rejected ones never do.
export default function AdminShopRegistrationsPage() {
  const { refreshPublicShops } = useShops();
  const [filter, setFilter] = useState("Pending");
  const [state, setState] = useState({ loading: true, registrations: [], counts: {}, error: null });
  const [message, setMessage] = useState("");

  const load = useCallback(async (signal) => {
    try {
      const status = filter === "All" ? "" : filter.toLowerCase();
      const [list, ...totals] = await Promise.all([
        fetchShopRegistrations({ status }, signal),
        ...statuses.map((item) => fetchShopRegistrations({ status: item, limit: 1 }, signal)),
      ]);
      setState({
        loading: false,
        registrations: list.data,
        counts: Object.fromEntries(statuses.map((item, index) => [item, totals[index].pagination.total])),
        error: null,
      });
    } catch (error) {
      if (error.name !== "AbortError") setState((current) => ({ ...current, loading: false, error }));
    }
  }, [filter]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function review(registration, decision, reason) {
    const result = await reviewShopRegistration(registration.id, decision, reason);
    setMessage(decision === "approved"
      ? `${registration.name} was approved and is now listed for customers.`
      : `${registration.name} was rejected and will not be listed.`);
    await Promise.all([load(), refreshPublicShops?.()]);
    return result;
  }

  const { registrations, counts } = state;
  const total = statuses.reduce((sum, item) => sum + (counts[item] || 0), 0);

  return <div className="min-h-screen bg-[#f0f4f9] text-[#102847]">
    <AdminHeader />
    <main className="mx-auto max-w-[1200px] px-[18px] py-8 md:py-10">
      <p className="m-0 text-xs font-bold tracking-[.12em] text-[#315b82]">PLATFORM MANAGEMENT</p>
      <h1 className="mb-0 mt-2 text-3xl font-bold">Shop registrations</h1>
      <p className="mb-0 mt-2 text-sm text-slate-600">Review submitted shop details and decide whether each business can appear in the customer directory.</p>
      {state.error?.status === 401 || state.error?.status === 403
        ? <section className="mt-6 rounded-2xl border border-[#d6dfea] bg-white"><AdminAccessMessage status={state.error.status} message={state.error.message} /></section>
        : <>
          <section aria-label="Registration totals" className="mt-6 grid gap-3 sm:grid-cols-3">
            {[["Pending review", counts.pending, "text-amber-800"], ["Approved and listed", counts.approved, "text-emerald-800"], ["Rejected", counts.rejected, "text-red-800"]].map(([label, count, color]) => <div key={label} className="rounded-xl border border-[#d6dfea] bg-white p-4"><p className="m-0 text-xs font-semibold text-slate-500">{label}</p><p className={`mb-0 mt-2 text-2xl font-bold ${color}`}>{count ?? "–"}</p></div>)}
          </section>
          <section className="mt-7 overflow-hidden rounded-2xl border border-[#d6dfea] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8edf3] p-4 md:p-5"><div><h2 className="m-0 text-lg font-bold">Submitted businesses</h2><p className="mb-0 mt-1 text-xs text-slate-500">{total} registration{total === 1 ? "" : "s"} total</p></div><div role="group" aria-label="Filter registrations" className="flex flex-wrap gap-2">{filters.map((item) => <button key={item} type="button" onClick={() => { setFilter(item); setMessage(""); }} aria-pressed={filter === item} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${filter === item ? "border-[#163f6b] bg-[#163f6b] text-white" : "border-[#d6dfea] text-[#46617d] hover:bg-[#f5f8fb]"}`}>{item}</button>)}</div></div>
            {message && <p role="status" className="m-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
            {state.error && <p role="alert" className="m-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error.message || "Could not load registrations."}</p>}
            {state.loading ? <p role="status" className="m-0 px-5 py-12 text-center text-sm text-slate-500">Loading registrations…</p>
              : !registrations.length ? <div className="px-5 py-14 text-center"><span className="mx-auto grid size-12 place-items-center rounded-full bg-[#e7eef6] text-[#315b82]"><Icon name="store" size={22}/></span><h3 className="mb-0 mt-4 text-lg font-bold">{total ? `No ${filter.toLowerCase()} registrations` : "No shop registrations yet"}</h3><p className="mx-auto mb-0 mt-2 max-w-lg text-sm leading-6 text-slate-500">{total ? "Choose another status filter to see the other submissions." : "Shop applications submitted through the registration form will appear here for review."}</p><Link to="/shop-register" className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-[#315b82] px-4 text-sm font-semibold text-[#315b82] hover:bg-[#f5f8fb]">Open shop registration form</Link></div>
                : <ul className="divide-y divide-[#edf1f5]">{registrations.map((registration) => <RegistrationItem key={registration.id} registration={registration} onReview={review} />)}</ul>}
          </section>
        </>}
    </main>
  </div>;
}

function RegistrationItem({ registration, onReview }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decide(decision) {
    setBusy(true);
    setError("");
    try {
      await onReview(registration, decision, decision === "rejected" ? reason : "");
    } catch (reviewError) {
      setError(reviewError.message || "Could not update this registration. Refresh and try again.");
      setBusy(false);
    }
  }

  return <li className="p-5 md:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="m-0 text-xs font-semibold text-slate-500">Submitted {registration.submittedAt ? new Date(registration.submittedAt).toLocaleString() : "date unavailable"}</p><h3 className="mb-0 mt-1 text-lg font-bold">{registration.name}</h3><p className="mb-0 mt-1 text-sm text-slate-600">{[registration.category, registration.serviceType].filter(Boolean).join(" · ") || "Category not provided"}</p></div><span className={`rounded-full px-3 py-1.5 text-xs font-bold capitalize ${statusStyles[registration.status] || "bg-slate-100 text-slate-700"}`}>{registration.status === "approved" ? "Approved · listed" : registration.status === "rejected" ? "Rejected · not listed" : registration.status}</span></div>
    {registration.description && <p className="mb-0 mt-4 text-sm leading-6 text-slate-600">{registration.description}</p>}
    <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3"><Detail label="Address" value={registration.address}/><Detail label="Direct phone" value={registration.phone}/><Detail label="Email" value={registration.email}/><Detail label="Operating hours" value={registration.operatingHours}/><Detail label="Owner account" value={registration.owner ? `${registration.owner.name} · ${registration.owner.email}` : ""}/><Detail label="Emergency services" value={registration.supportsEmergency ? "Offered" : "Not offered"}/></dl>
    {registration.rejectionReason && <p className="mb-0 mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800"><strong>Rejection reason:</strong> {registration.rejectionReason}</p>}
    {error && <p role="alert" className="mb-0 mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    {registration.status === "pending" && (rejecting
      ? <div className="mt-5 max-w-xl"><label className="block text-sm font-semibold">Rejection reason (optional)<textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} rows={3} className="mt-1.5 w-full rounded-lg border-2 border-[#d6dfea] px-3 py-2 text-sm font-normal outline-none focus:border-[#315b82]" placeholder="e.g. The business address could not be verified." /></label><p className="mb-0 mt-1 text-xs text-slate-500">{reason.length}/500 · recorded with the decision.</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => decide("rejected")} className="inline-flex min-h-10 items-center rounded-lg bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">{busy ? "Rejecting…" : "Confirm rejection"}</button><button type="button" disabled={busy} onClick={() => { setRejecting(false); setReason(""); }} className="inline-flex min-h-10 items-center rounded-lg border border-[#d6dfea] px-4 text-sm font-semibold text-[#46617d]">Cancel</button></div></div>
      : <div className="mt-5 flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => decide("approved")} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"><Icon name="check" size={15}/>{busy ? "Approving…" : "Approve and list"}</button><button type="button" disabled={busy} onClick={() => setRejecting(true)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-red-300 px-4 text-sm font-semibold text-red-700 hover:bg-red-50"><span aria-hidden="true" className="text-base leading-none">×</span>Reject</button></div>)}
    {registration.reviewedAt && <p className="mb-0 mt-4 text-xs text-slate-500">Reviewed {new Date(registration.reviewedAt).toLocaleString()}{registration.reviewedBy ? ` by ${registration.reviewedBy.name}` : ""}</p>}
  </li>;
}

function Detail({ label, value }) {
  return <div><dt className="text-xs text-slate-500">{label}</dt><dd className="mb-0 mt-1 break-words font-semibold">{value || "Not provided"}</dd></div>;
}
