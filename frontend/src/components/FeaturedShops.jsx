import Icon from "./Icon.jsx";
import SectionHeading from "./SectionHeading.jsx";
import ShopCard from "./ShopCard.jsx";

export default function FeaturedShops({
  shops,
  query,
  location,
  searched,
  loading,
  error,
  onShopSelect,
  onReset,
  onRetry,
}) {
  return (
    <section className="bg-pale py-[69px] pb-[76px] max-sm:py-[52px]" id="shops">
      <div className="mx-auto w-[calc(100%-36px)] max-w-[1200px]">
        <SectionHeading
          title="Approved repair shops"
          action={
            <a className="mt-[19px] inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border-2 border-[#244b70] px-3 text-[13px] font-semibold transition bg-[#244b70] text-white hover:bg-[#163f6b] max-sm:px-2" href="/repair-shops">
              See all shops
            </a>
          }
        />
        {searched && query.trim() && (
          <p className="-mt-3 mb-5 text-[15px] text-[#586e86]">
            Results for “{query.trim()}”{location && location !== "Your location" ? ` near ${location}` : ""}
          </p>
        )}
        {loading ? (
          <p role="status" className="rounded-[13px] border-2 border-[#e0e8f0] bg-white px-5 py-10 text-center text-sm text-[#718198]">
            Loading approved repair shops…
          </p>
        ) : error ? (
          <div role="alert" className="rounded-[13px] border-2 border-red-200 bg-white px-5 py-8 text-center">
            <p className="m-0 text-sm text-red-800">{error}</p>
            <button className="mt-4 rounded-lg border-2 border-[#244b70] px-3 py-2 text-[13px] font-semibold text-[#244b70] hover:bg-[#f0f4f8]" onClick={onRetry} type="button">
              Try again
            </button>
          </div>
        ) : shops.length ? (
          <div className="grid grid-cols-1 gap-[14px] md:grid-cols-3 md:gap-[19px]">
            {shops.map((shop) => <ShopCard key={shop.name} shop={shop} onDetails={onShopSelect} />)}
          </div>
        ) : (
          <div className="grid justify-items-center rounded-[13px] border-2 border-[#e0e8f0] bg-white px-5 py-10 text-center">
            <span className="mb-2 grid size-[42px] place-items-center rounded-[10px] bg-[#e6eef7] text-[#345b7e]"><Icon name="search" size={22} /></span>
            <h3 className="my-1 text-[17px] font-semibold">
              {searched && query.trim() ? `No shops found for “${query.trim()}”` : "No approved shops available yet"}
            </h3>
            <p className="my-2 mb-4 text-[15px] text-[#718198]">
              {searched && query.trim()
                ? "Try another repair category or browse all of our verified shops."
                : "Approved repair shops will appear here once they are reviewed."}
            </p>
            {searched && query.trim() && (
              <button className="rounded-lg border-2 border-[#244b70] px-3 py-2 text-[13px] font-semibold bg-[#244b70] text-white hover:bg-[#163f6b]" onClick={onReset} type="button">
                Browse all shops
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
