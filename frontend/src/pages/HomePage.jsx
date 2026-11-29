import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import CategorySection from "../components/CategorySection.jsx";
import CustomerDashboard from "../components/CustomerDashboard.jsx";
import FeaturedShops from "../components/FeaturedShops.jsx";
import Footer from "../components/Footer.jsx";
import Header from "../components/Header.jsx";
import HeroSection from "../components/HeroSection.jsx";
import ShopDetailsDialog from "../components/ShopDetailsDialog.jsx";
import StepsSection from "../components/StepsSection.jsx";
import { useShops } from "../context/ShopContext.jsx";
import { serviceNames, supportsService } from "../data/services.js";

export default function HomePage() {
  const {
    serverShops: shops,
    serverShopsLoading,
    serverShopsError,
    refreshPublicShops,
  } = useShops();
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("Your location");
  const [searched, setSearched] = useState(false);
  const [selectedShop, setSelectedShop] = useState(null);

  const { hash } = useLocation();

  useEffect(() => {
    refreshPublicShops();
  }, [refreshPublicShops]);

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
  }, [hash]);

  const visibleShops = useMemo(() => {
    if (!searched || !query.trim()) return shops;
    const searchTerm = query.trim().toLowerCase();
    const category = serviceNames.find((name) => name.toLowerCase() === searchTerm);
    if (category) return shops.filter((shop) => supportsService(shop, category));
    return shops.filter((shop) =>
      [shop.name, ...shop.services].some((value) =>
        value.toLowerCase().includes(searchTerm),
      ),
    );
  }, [query, searched, shops]);

  function handleSearch(event) {
    event.preventDefault();
    setSearched(true);
    document.getElementById("shops")?.scrollIntoView({ behavior: "smooth" });
  }

  function selectCategory(category) {
    setQuery(category);
    setSearched(true);
    document.getElementById("shops")?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <main id="top" className="min-h-screen overflow-hidden text-navy">
      <Header />
      <HeroSection
        query={query}
        location={location}
        onQueryChange={setQuery}
        onLocationChange={setLocation}
        onSearch={handleSearch}
      />
      <CustomerDashboard />
      <CategorySection onSelectCategory={selectCategory} />
      <FeaturedShops
        shops={visibleShops}
        query={query}
        location={location}
        searched={searched}
        loading={serverShopsLoading}
        error={serverShopsError}
        onShopSelect={setSelectedShop}
        onReset={() => {
          setQuery("");
          setSearched(false);
        }}
        onRetry={refreshPublicShops}
      />
      <StepsSection />
      <Footer />
      {selectedShop && (
        <ShopDetailsDialog
          shop={selectedShop}
          onClose={() => setSelectedShop(null)}
        />
      )}
    </main>
  );
}
