import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import Icon from "../components/Icon.jsx";
import Logo from "../components/Logo.jsx";
import ProfileMenu from "../components/ProfileMenu.jsx";
import useCustomer from "../context/useCustomer.js";


export default function OwnerLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const customer = useCustomer();
  const navigation = [["/owner/dashboard", "Dashboard"], ["/owner/requests", "Booking requests"], ["/owner/emergency-requests", "Emergency requests"], ["/owner/profile", "Shop profile"], ["/owner/services", "Shop Services"]];

  return (
    <div className="owner-workspace flex min-h-screen flex-col bg-pale text-navy [&_main]:w-full [&_main]:flex-1">
      <header className="relative z-10 h-20 border-b-2 border-[#d6dfea] bg-white">
        <div className="mx-auto flex h-full w-[calc(100%-36px)] max-w-[1200px] items-center justify-between">
          <Logo />
          <nav
            id="owner-navigation"
            aria-label="Owner navigation"
            className={`${menuOpen ? "flex" : "hidden"} absolute inset-x-[18px] top-full flex-col gap-0 rounded-xl border-2 border-slate-200 bg-white p-2 shadow-xl xl:static xl:flex xl:h-full xl:flex-row xl:items-center xl:gap-5 xl:border-0 xl:bg-transparent xl:p-0 xl:shadow-none`}
          >
            {navigation.map(([to, label]) => {
              const active = pathname === to || pathname.startsWith(`${to}/`);
              return (
                <NavLink
                  key={to}
                  to={to}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[42px] items-center px-3 text-[15px] font-medium transition hover:text-navy xl:relative xl:h-auto xl:min-h-[42px] xl:px-0 xl:py-2 ${active ? "text-navy after:absolute after:inset-x-0 after:bottom-1 after:h-0.5 after:bg-[#285982] after:content-['']" : "text-slate-600"}`}
                  onClick={() => setMenuOpen(false)}
                >
                  {label}
                </NavLink>
              );
            })}
          </nav>
          <div className="flex items-center gap-2">
            <button
              className="grid size-9 place-items-center rounded-lg border-2 border-slate-200 text-navy hover:bg-slate-50 xl:hidden"
              type="button"
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={menuOpen}
              aria-controls="owner-navigation"
              onClick={() => setMenuOpen((current) => !current)}
            >
              <Icon name="menu" size={18} />
            </button>
            {customer
              ? <ProfileMenu customer={customer} />
              : <Link className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-blue px-3.5 text-sm font-semibold text-white transition hover:bg-[#0c2e53]" to="/login">Log in</Link>}
          </div>
        </div>
      </header>
      <Outlet />
      <footer className="border-t-2 border-[#d6dfea] bg-white px-[18px] py-6 text-center text-xs text-[#6a7b91]">HomeFix · Shop owner workspace</footer>
    </div>
  );
}
