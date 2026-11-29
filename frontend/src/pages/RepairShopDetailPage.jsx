import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Header from "../components/Header.jsx";
import Footer from "../components/Footer.jsx";
import Icon from "../components/Icon.jsx";
import { fetchShopDetails, ShopNotFoundError } from "../data/shopApi.js";

export default function RepairShopDetailPage() {
  const { shopSlug } = useParams();
  const isApiShop = /^\d+$/.test(shopSlug || "");
  const [remote, setRemote] = useState({ id: null, shop: null, error: "", notFound: false });

  useEffect(() => {
    if (!isApiShop) return undefined;
    const controller = new AbortController();
    fetchShopDetails(shopSlug, controller.signal)
      .then((shop) => setRemote({ id: shopSlug, shop, error: "", notFound: false }))
      .catch((error) => {
        if (error.name === "AbortError") return;
        setRemote({
          id: shopSlug,
          shop: null,
          error: error.message,
          notFound: error instanceof ShopNotFoundError,
        });
      });
    return () => controller.abort();
  }, [isApiShop, shopSlug]);

  const loading = isApiShop && remote.id !== shopSlug;
  const shop = isApiShop && remote.id === shopSlug ? remote.shop : null;

  if (loading) {
    return <PageMessage message="Loading repair shop…" status />;
  }
  if (isApiShop && remote.error && !remote.notFound) {
    return <PageMessage message={remote.error} error />;
  }
  if (!shop) {
    return <PageMessage message="This repair shop may have moved or is no longer listed." title="Shop not found" />;
  }

  return (
    <div className="repair-shop-detail-page min-h-screen bg-white text-[#102847]">
      <Header />
      <section className="mx-auto max-w-[1200px] px-[18px] pb-6 pt-5 md:px-0">
        <div className="relative grid h-[150px] place-items-center overflow-hidden rounded-xl bg-[#173f6b] md:h-[205px]">
          {shop.image ? (
            <img alt={`${shop.name} repair service`} className="absolute inset-0 size-full object-cover" src={shop.image} />
          ) : (
            <Icon name="store" size={88} className="text-[#8caecc]/50" />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 py-4 md:gap-4">
          <div className="grid size-[58px] shrink-0 place-items-center rounded-xl border-2 border-[#d7e1eb] bg-white text-[#315b82] shadow-sm">
            <Icon name="store" size={30} />
          </div>
          <div className="min-w-[210px] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="m-0 text-[24px] font-bold tracking-[-.7px] md:text-[30px]">{shop.name}</h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#e5f5ed] px-2 py-1 text-[10px] font-semibold text-[#258a62]">
                <Icon name="shieldCheck" size={12} /> Verified by HomeFix
              </span>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[#708198]">
              <span>{shop.reviews > 0 ? `${shop.rating} · ${shop.reviews} reviews` : "No reviews yet"}</span>
              <span className="flex items-center gap-1"><Icon name="pin" size={12} />{shop.location}</span>
              {shop.profile?.operatingHours && (
                <span className="flex items-center gap-1"><Icon name="clock" size={12} />{shop.profile.operatingHours}</span>
              )}
            </div>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            {shop.phone && (
              <a className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-md border-2 border-[#315b82] px-3 text-[11px] font-semibold text-white bg-[#315b82] hover:bg-[#244b70] sm:flex-none" href={`tel:${shop.phone.replace(/[\s()-]/g, "")}`}>
                <Icon name="phone" size={13} /> Contact Shop
              </a>
            )}
            <Link className="request-repair-button inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#163f6b] px-3 text-[11px] font-semibold text-white sm:flex-none" to="/request-repair">
              <Icon name="wrench" size={13} /> Request a Repair
            </Link>
          </div>
        </div>
      </section>

      <main className="bg-[#f0f4f9] px-[18px] py-6 md:py-8">
        <div className="mx-auto grid max-w-[1200px] items-start gap-4 md:grid-cols-[minmax(0,1fr)_340px] md:gap-6">
          <div className="grid gap-4">
            <section className="rounded-xl border-2 border-[#dbe3ec] bg-white p-5 md:p-6">
              <h2 className="m-0 text-base font-bold">About the shop</h2>
              <p className="mb-0 mt-3 text-[12px] leading-[1.65] text-[#718197]">
                {shop.description || "No description provided."}
              </p>
            </section>
            <section className="rounded-xl border-2 border-[#dbe3ec] bg-white p-5 md:p-6">
              <h2 className="mb-3 mt-0 text-base font-bold">Services offered</h2>
              {shop.services.length ? (
                <div className="flex flex-wrap gap-2">
                  {shop.services.map((service) => (
                    <span className="rounded-full bg-[#e7eef6] px-3 py-1.5 text-xs font-medium text-[#315b82]" key={service}>
                      {service}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="m-0 text-sm text-[#718197]">No service categories listed.</p>
              )}
            </section>
            <section className="rounded-xl border-2 border-[#dbe3ec] bg-white p-5 md:p-6">
              <h2 className="m-0 text-base font-bold">Customer reviews</h2>
              <p className="mb-0 mt-3 text-sm text-[#718197]">
                {shop.reviews > 0
                  ? `${shop.reviews} customer reviews are available.`
                  : "No customer reviews have been submitted yet."}
              </p>
            </section>
          </div>

          <aside className="grid gap-4">
            <section className="rounded-xl border-2 border-[#dbe3ec] bg-white p-5">
              <h2 className="mb-4 mt-0 text-sm font-bold">Shop information</h2>
              {shop.serviceType && <Info icon="home" title="Service type" detail={shop.serviceType} />}
              {shop.profile?.operatingHours && <Info icon="clock" title="Operating hours" detail={shop.profile.operatingHours} />}
              <Info icon="pin" title="Address" detail={shop.profile?.address || shop.location} />
              <Info icon="wrench" title="Emergency repairs" detail={shop.supportsEmergency ? "Offered" : "Not offered"} />
            </section>
            <section className="rounded-xl border-2 border-[#dbe3ec] bg-white p-5">
              <h2 className="mb-3 mt-0 text-sm font-bold">Contact shop</h2>
              {shop.phone && (
                <a className="mb-2 flex min-h-10 items-center gap-2.5 rounded-lg border border-[#dbe3ec] px-3 text-[11px] font-semibold text-[#244b70] hover:bg-[#f0f4f8]" href={`tel:${shop.phone.replace(/[\s()-]/g, "")}`}>
                  <Icon name="phone" size={13} /> {shop.phone}
                </a>
              )}
              {shop.email && (
                <a className="flex min-h-10 items-center gap-2.5 rounded-lg border border-[#dbe3ec] px-3 text-[11px] font-semibold text-[#244b70] hover:bg-[#f0f4f8]" href={`mailto:${shop.email}`}>
                  <Icon name="mail" size={13} /> {shop.email}
                </a>
              )}
              {!shop.phone && !shop.email && <p className="m-0 text-xs text-[#718197]">No contact details provided.</p>}
            </section>
          </aside>
        </div>
      </main>
      <Footer />
    </div>
  );
}

function PageMessage({ message, title, status = false, error = false }) {
  return (
    <div className="min-h-screen bg-white text-[#102847]">
      <Header />
      <main className="mx-auto max-w-[900px] px-5 py-24 text-center">
        {title && <h1 className="text-3xl font-bold">{title}</h1>}
        <p role={status ? "status" : error ? "alert" : undefined} className="text-[#6b7c91]">{message}</p>
        <Link className="mt-4 inline-flex rounded-lg bg-[#163f6b] px-5 py-3 text-sm font-semibold text-white" to="/repair-shops">
          Back to repair shops
        </Link>
      </main>
      <Footer />
    </div>
  );
}

function Info({ icon, title, detail }) {
  return (
    <div className="mb-3 flex items-start gap-2.5">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#e4edf6] text-[#315b82]">
        <Icon name={icon} size={14} />
      </span>
      <span>
        <b className="block text-[10px]">{title}</b>
        <small className="text-[9px] leading-4 text-[#718197]">{detail}</small>
      </span>
    </div>
  );
}
