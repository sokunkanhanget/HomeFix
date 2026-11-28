import { Link, useLocation } from "react-router-dom";
import Logo from "./Logo.jsx";

const links = [
  ["/admin/shops", "Shop registrations"],
  ["/admin/users", "Users"],
  ["/admin/activity", "Activity log"],
  ["/", "Customer site"],
];

// Shared header for the administrator pages.
export default function AdminHeader() {
  const { pathname } = useLocation();
  return <header className="border-b border-[#d6dfea] bg-white px-[18px] py-4"><div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4">
    <div className="flex items-center gap-4"><Logo/><span className="rounded-full bg-[#e8edf5] px-3 py-1.5 text-xs font-bold text-[#315b82]">Admin</span></div>
    <nav className="flex flex-wrap items-center gap-4 text-sm font-semibold">{links.map(([to, label]) => <Link key={to} to={to} aria-current={pathname === to ? "page" : undefined} className={pathname === to ? "text-[#102847]" : "text-[#53677f] hover:text-[#102847]"}>{label}</Link>)}</nav>
  </div></header>;
}

// Shown instead of a page's content when the API refuses access.
export function AdminAccessMessage({ status, message }) {
  return <div role="alert" className="px-5 py-12 text-center">
    <h2 className="m-0 text-lg font-bold">{status === 401 ? "Please log in" : status === 403 ? "Administrator access required" : "Something went wrong"}</h2>
    <p className="mb-0 mt-2 text-sm text-slate-600">{status === 401 ? "Log in with an administrator account to continue." : status === 403 ? "Only administrators can use this page." : message}</p>
    {status === 401 && <Link to="/login" className="mt-4 inline-flex rounded-lg bg-[#163f6b] px-4 py-2.5 text-sm font-semibold text-white">Log in</Link>}
  </div>;
}
