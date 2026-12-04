import React, { useState, useEffect, useRef, useCallback } from "react";
import L from "leaflet";
import {
  Phone,
  Search,
  Locate,
  AlertCircle,
  Star,
  Activity,
  MapPin,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useLanguage } from "../../context/LanguageContext";
import {
  attachClinicalTileLayer,
  fetchNearbyHospitals,
  fetchApproximateLocation,
  geocodeLocationQuery,
  buildDirectionsUrl,
  createUserMarkerIcon,
  createHospitalPinHtml,
  ClinicalHospitalResult,
} from "../../utils/clinicalMap";

export type NearbyHospital = ClinicalHospitalResult;

const RADIUS_OPTIONS = [
  { label: "1 km", value: 1000 },
  { label: "3 km", value: 3000 },
  { label: "5 km", value: 5000 },
  { label: "10 km", value: 10000 },
  { label: "25 km", value: 25000 },
];

export default function NearbyHospitalsMap() {
  const { t } = useLanguage();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const markersRef = useRef<Map<number, L.Marker>>(new Map());
  const radiusRef = useRef<number>(5000);

  const [userLoc, setUserLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [locationLabel, setLocationLabel] = useState<string>("");
  const [hospitals, setHospitals] = useState<NearbyHospital[]>([]);
  const [selected, setSelected] = useState<NearbyHospital | null>(null);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNote, setInfoNote] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [locationInput, setLocationInput] = useState("");
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [radius, setRadius] = useState(5000);
  const [mapReady, setMapReady] = useState(false);

  radiusRef.current = radius;

  const fetchHospitalsForCoords = useCallback(async (lat: number, lng: number, rad: number) => {
    setLoading(true);
    setError(null);
    setInfoNote(null);
    try {
      const data = await fetchNearbyHospitals({ lat, lng, radius: rad });
      setHospitals(data.hospitals || []);
      if (data.expandedRadius && (data.hospitals || []).length > 0) {
        setInfoNote(`No facilities found within ${rad / 1000} km — expanded search to ${data.usedRadius / 1000} km.`);
      } else if ((data.hospitals || []).length === 0) {
        setError("No hospitals found near this location. Try clicking a nearby town or searching a city name.");
      }
      setTimeout(() => mapRef.current?.invalidateSize(), 100);
    } catch {
      setError("Unable to load nearby hospitals right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  const applySearchCenter = useCallback(
    (lat: number, lng: number, label: string, rad = radiusRef.current, zoom = 13) => {
      const loc = { lat, lng };
      setUserLoc(loc);
      setLocationLabel(label);
      setSelected(null);

      if (mapRef.current) {
        userMarkerRef.current?.remove();
        userMarkerRef.current = L.marker([loc.lat, loc.lng], {
          icon: createUserMarkerIcon(),
          zIndexOffset: 1000,
        }).addTo(mapRef.current);
        mapRef.current.setView([loc.lat, loc.lng], zoom, { animate: true });
      }
      fetchHospitalsForCoords(loc.lat, loc.lng, rad);
    },
    [fetchHospitalsForCoords]
  );

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
      zoomControl: false,
      attributionControl: false,
    });

    attachClinicalTileLayer(map, 19);
    L.control.zoom({ position: "bottomright" }).addTo(map);

    map.on("click", (ev: L.LeafletMouseEvent) => {
      const { lat, lng } = ev.latlng;
      applySearchCenter(
        lat,
        lng,
        `Selected Pin (${lat.toFixed(3)}°, ${lng.toFixed(3)}°)`,
        radiusRef.current,
        Math.max(map.getZoom(), 13)
      );
    });

    mapRef.current = map;
    setMapReady(true);

    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      userMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, [applySearchCenter]);

  // Render markers when hospitals list updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current.clear();

    hospitals.forEach((h) => {
      const icon = L.divIcon({
        className: "",
        html: createHospitalPinHtml(selected?.id === h.id),
        iconSize: [42, 42],
        iconAnchor: [21, 42],
        popupAnchor: [0, -40],
      });

      const marker = L.marker([h.lat, h.lng], { icon })
        .addTo(map)
        .bindPopup(
          `<div style="font-family:var(--font-sans);min-width:180px;">
            <div style="font-weight:800;font-size:13px;margin-bottom:4px;">${h.name}</div>
            <div style="font-size:11px;opacity:0.8;margin-bottom:6px;">${h.address || ""}</div>
            <div style="font-size:11px;font-weight:700;color:var(--accent);">📍 ${(h.distance ?? 0).toFixed(1)} km away</div>
          </div>`
        );

      marker.on("click", () => {
        setSelected(h);
        const card = document.getElementById(`hospital-card-${h.id}`);
        if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
      });

      markersRef.current.set(h.id, marker);
    });
  }, [hospitals, mapReady]);

  // Update pin highlight when selected hospital changes
  useEffect(() => {
    markersRef.current.forEach((marker, id) => {
      const isSelected = selected?.id === id;
      marker.setIcon(
        L.divIcon({
          className: "",
          html: createHospitalPinHtml(isSelected),
          iconSize: [42, 42],
          iconAnchor: [21, 42],
          popupAnchor: [0, -40],
        })
      );
      if (isSelected) {
        marker.openPopup();
      }
    });
  }, [selected]);

  const fallbackToApproximateLocation = useCallback(
    async (reason?: string) => {
      try {
        const approx = await fetchApproximateLocation();
        applySearchCenter(approx.lat, approx.lng, `${approx.label} (Approx.)`, radiusRef.current, 13);
        if (reason) {
          setInfoNote(`${reason} Showing hospitals near ${approx.label}. Search any city or click the map to change location.`);
        }
      } catch {
        applySearchCenter(17.385, 78.4867, "Hyderabad, India", radiusRef.current, 13);
      }
    },
    [applySearchCenter]
  );

  const locateUser = useCallback(() => {
    setLocating(true);
    setError(null);

    if (!navigator.geolocation) {
      setLocating(false);
      fallbackToApproximateLocation("Browser GPS unavailable.");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        applySearchCenter(pos.coords.latitude, pos.coords.longitude, "Live GPS Location", radiusRef.current, 14);
      },
      () => {
        setLocating(false);
        fallbackToApproximateLocation("GPS access was unavailable.");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  }, [applySearchCenter, fallbackToApproximateLocation]);

  useEffect(() => {
    if (mapReady && !userLoc) {
      locateUser();
    }
  }, [mapReady]);

  const handleLocationSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = locationInput.trim();
    if (!q) return;

    setSearchingPlace(true);
    setError(null);
    try {
      const matches = await geocodeLocationQuery(q);
      if (matches.length === 0) {
        setError(`Could not find location "${q}". Try a city name, area, or postal code.`);
      } else {
        const best = matches[0];
        applySearchCenter(best.lat, best.lng, best.displayName.split(",").slice(0, 2).join(", "), radius, 13);
      }
    } catch {
      setError("Location search failed. Please check your connection and try again.");
    } finally {
      setSearchingPlace(false);
    }
  };

  const handleRadiusChange = (nextRadius: number) => {
    setRadius(nextRadius);
    if (userLoc) {
      fetchHospitalsForCoords(userLoc.lat, userLoc.lng, nextRadius);
    }
  };

  const filtered = hospitals.filter(
    (h) =>
      h.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (h.address || "").toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto space-y-8 animate-fadeIn">

      {/* ── Header ── */}
      <div className="card !p-10 !bg-bg-elevated/50 border-2 border-accent/20 rounded-[40px] flex flex-col lg:flex-row lg:items-center justify-between gap-8 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 left-0 w-64 h-64 bg-accent/5 rounded-full blur-[100px] -ml-32 -mt-32" />
        <div className="relative z-10 space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-accent text-black rounded-lg text-[10px] font-black uppercase tracking-widest">
            <Activity className="w-3 h-3" /> {t("live_grid_system")}
          </div>
          <h2 className="text-4xl font-black text-white uppercase tracking-tighter">
            {t("nav_hospitals_map").split(" ")[0]} <span className="text-accent italic">Intelligence</span> Hub
          </h2>
          <p className="text-lg text-text-secondary font-medium">
            {t("clinical_sector_desc")} <span className="text-white font-bold">{radius / 1000}km</span> clinical sector.
            {locationLabel && (
              <span className="block text-sm text-accent font-bold mt-1">
                Active Location: {locationLabel}
              </span>
            )}
          </p>
        </div>

        <div className="relative z-10 flex flex-col sm:flex-row gap-3 w-full lg:w-auto">
          <form onSubmit={handleLocationSearch} className="flex gap-2 flex-1 sm:min-w-[290px]">
            <div className="relative flex-1">
              <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-accent" />
              <input
                type="text"
                placeholder="Search any city, area, or pincode..."
                className="input !h-14 !pl-11 !pr-3 !text-sm !rounded-2xl"
                value={locationInput}
                onChange={(e) => setLocationInput(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={searchingPlace || !locationInput.trim()}
              className="btn-secondary !h-14 !px-5 !rounded-2xl cursor-pointer"
            >
              {searchingPlace ? "..." : "Go"}
            </button>
          </form>

          <button onClick={locateUser} disabled={locating} className="btn-primary !h-14 !px-7 group shadow-2xl shadow-accent/20 border-none cursor-pointer">
            <Locate className={`w-5 h-5 ${locating ? "animate-spin" : "group-hover:rotate-90 transition-transform"}`} />
            <span className="text-xs uppercase tracking-widest">{locating ? t("home_inspecting") + "..." : t("sync_matrix")}</span>
          </button>
        </div>
      </div>

      {infoNote && (
        <div className="card !p-4 border border-accent/30 bg-accent/10 rounded-2xl flex items-center justify-between gap-4">
          <p className="text-sm font-medium text-text-primary">{infoNote}</p>
          <span className="text-[11px] font-bold uppercase tracking-wider text-accent shrink-0">Tip: Click map to move pin</span>
        </div>
      )}

      {error && (
        <div className="card !p-5 border-2 border-amber-warn/40 bg-amber-warn/10 rounded-3xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-amber-warn shrink-0" />
            <p className="text-sm font-medium text-text-primary">{error}</p>
          </div>
          <button
            onClick={locateUser}
            className="px-4 py-2 rounded-xl bg-accent text-black text-xs font-black uppercase tracking-wider border-none cursor-pointer"
          >
            Retry GPS
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start xl:h-[calc(100vh-12rem)]">
        {/* ── Map ── */}
        <div className="xl:col-span-8 card !p-0 overflow-hidden relative border-2 border-white/5 rounded-[40px] shadow-2xl group min-h-[420px] h-[58vh] xl:h-[calc(100vh-12rem)] bg-bg-void xl:sticky xl:top-28">
          <div ref={mapContainerRef} className="absolute inset-0 z-0 grayscale-[0.4] contrast-[1.1] group-hover:grayscale-0 transition-all duration-700" />
          <AnimatePresence>
            {loading && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-bg-void/80 backdrop-blur-xl z-20 flex flex-col items-center justify-center gap-6">
                <div className="w-20 h-20 border-4 border-accent/20 border-t-accent rounded-full animate-spin" />
                <p className="text-xs font-black uppercase tracking-[0.4em] text-accent animate-pulse">Mapping Regional Grid...</p>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="absolute bottom-10 left-10 z-10 space-y-4 pointer-events-none">
            <div className="bg-black/60 backdrop-blur-xl border border-white/10 p-5 rounded-[32px] shadow-2xl space-y-1">
              <p className="text-[10px] font-black uppercase text-text-dim tracking-widest">{t("active_sensor")}</p>
              <p className="text-xl font-black text-white">Live Clinical Map</p>
              <p className="text-[11px] text-text-secondary">Click anywhere on the map to scan hospitals there</p>
            </div>
          </div>
        </div>

        {/* ── Sidebar ── */}
        <div className="xl:col-span-4 flex flex-col gap-6 overflow-hidden xl:h-[calc(100vh-12rem)]">
          <div className="space-y-4 xl:overflow-y-auto xl:pr-2 xl:flex-1">
            <div className="card !p-8 space-y-6 !bg-bg-elevated/30 border-2 border-white/5 rounded-[40px]">
              <div className="relative">
                <Search className="absolute left-6 top-1/2 -translate-y-1/2 w-6 h-6 text-text-dim" />
                <input
                  type="text"
                  placeholder={t("searching_results")}
                  className="input !h-16 !pl-16 !text-lg !rounded-3xl"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {RADIUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => handleRadiusChange(opt.value)}
                    className={`flex-1 min-w-[60px] py-3.5 rounded-2xl text-[11px] font-black uppercase tracking-widest transition-all border-none cursor-pointer ${radius === opt.value ? "bg-accent text-black shadow-xl shadow-accent/20" : "bg-bg-void text-text-secondary hover:text-white"}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <AnimatePresence mode="popLayout">
              {filtered.map((h, i) => (
                <motion.div
                  key={h.id}
                  id={`hospital-card-${h.id}`}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.03 }}
                  onClick={() => {
                    setSelected(h);
                    mapRef.current?.setView([h.lat, h.lng], 16, { animate: true });
                  }}
                  className={`card !p-8 cursor-pointer transition-all duration-500 border-2 rounded-[40px] relative overflow-hidden group ${selected?.id === h.id ? "border-accent bg-accent/5 shadow-2xl ring-4 ring-accent/5 scale-[1.02]" : "border-white/5 hover:border-white/10"}`}
                >
                  <div className="flex justify-between items-start gap-4">
                    <div className="space-y-3 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest border ${selected?.id === h.id ? "bg-accent text-black border-accent" : "bg-bg-void text-text-dim border-white/5 group-hover:text-white transition-colors"}`}>
                          {h.type}
                        </span>
                        <div className="flex items-center gap-1.5 text-amber-warn bg-amber-warn/10 px-2 py-1 rounded-lg border border-amber-warn/20">
                          <Star className="w-3 h-3 fill-current" />
                          <span className="text-[10px] font-black">{h.rating.toFixed(1)}</span>
                          <span className="text-[10px] text-text-dim font-bold">({h.reviews})</span>
                        </div>
                      </div>
                      <h4 className="font-black text-2xl text-white leading-tight group-hover:text-accent transition-colors">{h.name}</h4>
                    </div>
                    <span className="text-2xl font-black text-accent tracking-tighter whitespace-nowrap">
                      {h.distance?.toFixed(1)} <small className="text-xs uppercase opacity-60">km</small>
                    </span>
                  </div>
                  <p className="text-sm text-text-secondary font-medium mt-4 line-clamp-2 group-hover:text-text-primary transition-colors">{h.address}</p>

                  <div className="flex gap-4 mt-8 pt-6 border-t border-white/5">
                    <a
                      href={buildDirectionsUrl(h.lat, h.lng, userLoc)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="flex-1 btn-primary !py-4 !text-[10px] justify-center shadow-xl group-hover:scale-105 transition-transform border-none cursor-pointer"
                    >
                      {t("initialize_route")}
                    </a>
                    {h.phone && (
                      <a
                        href={`tel:${h.phone}`}
                        onClick={(e) => e.stopPropagation()}
                        className="w-14 h-14 bg-bg-void rounded-2xl flex items-center justify-center text-accent border border-white/5 hover:border-accent hover:shadow-xl transition-all"
                      >
                        <Phone className="w-6 h-6" />
                      </a>
                    )}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
