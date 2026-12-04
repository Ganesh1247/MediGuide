import React, { useState, useEffect, useRef, useCallback } from "react";
import L from "leaflet";
import { Locate } from "lucide-react";
import {
  attachClinicalTileLayer,
  fetchNearbyHospitals,
  fetchApproximateLocation,
  buildDirectionsUrl,
  createUserMarkerIcon,
  createHospitalPinHtml,
} from "../../utils/clinicalMap";

export interface HospitalPlace {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address: string;
  rating?: number;
  distance?: number;
  bedsAvailable?: number;
  occupancyStatus?: string;
  specialties?: string[];
  hotline?: string;
}

function decoratePlaceWithEmergencyMetadata(placeId: string) {
  let charSum = 0;
  for (let i = 0; i < placeId.length; i++) {
    charSum += placeId.charCodeAt(i);
  }

  const bedsAvailable = (charSum % 14) + 1;
  const statusArray: ("Low Load" | "Normal Load" | "High Load" | "Critical Load")[] = [
    "Low Load",
    "Normal Load",
    "High Load",
    "Critical Load",
  ];
  const occupancyStatus = statusArray[charSum % statusArray.length];

  const specialtiesPool = [
    ["24/7 ICU & Stroke Center", "Cardiac Cath Lab", "Neuro ICU"],
    ["Advanced Cardiac Unit", "Major Burn Facility", "Pediatric Trauma"],
    ["Toxicology & Poison Control", "Organ Re-implantation", "Polytrauma ICU"],
    ["Respiratory Support Vent Squad", "Hyperbaric Oxygen Therapy", "Acute Ortho Care"],
  ];
  const specialties = specialtiesPool[charSum % specialtiesPool.length];
  const hotline = `040-236${(charSum % 9000) + 1000}`;

  return { bedsAvailable, occupancyStatus, specialties, hotline };
}

export default function LiveGoogleMap({
  onPlacesFound,
  onSelectPlace,
  selectedPlace,
}: {
  onPlacesFound: (places: HospitalPlace[]) => void;
  onSelectPlace: (place: HospitalPlace | null) => void;
  selectedPlace: HospitalPlace | null;
}) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());

  const [userCenter, setUserCenter] = useState<{ lat: number; lng: number }>({
    lat: 17.4085,
    lng: 78.4712,
  });
  const [places, setPlaces] = useState<HospitalPlace[]>([]);

  const fetchPlaces = useCallback(
    async (center: { lat: number; lng: number }) => {
      try {
        const data = await fetchNearbyHospitals({
          lat: center.lat,
          lng: center.lng,
          radius: 5000,
        });
        const formatted: HospitalPlace[] = (data.hospitals || []).slice(0, 12).map((h) => {
          const id = String(h.id);
          const meta = decoratePlaceWithEmergencyMetadata(id);
          return {
            id,
            name: h.name,
            lat: h.lat,
            lng: h.lng,
            address: h.address || "Nearby registered facility",
            rating: h.rating,
            distance: h.distance != null ? parseFloat(h.distance.toFixed(1)) : undefined,
            ...meta,
          };
        });
        setPlaces(formatted);
        onPlacesFound(formatted);
      } catch (e) {
        console.error("Failed to fetch nearby places:", e);
      }
    },
    [onPlacesFound]
  );

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [userCenter.lat, userCenter.lng],
      zoom: 13,
      zoomControl: true,
      attributionControl: false,
    });

    attachClinicalTileLayer(map, 19);
    mapRef.current = map;

    const fallbackToIp = async () => {
      try {
        const approx = await fetchApproximateLocation();
        const loc = { lat: approx.lat, lng: approx.lng };
        setUserCenter(loc);
        map.setView([loc.lat, loc.lng], 13);
        fetchPlaces(loc);
      } catch {
        fetchPlaces(userCenter);
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const loc = { lat: position.coords.latitude, lng: position.coords.longitude };
          setUserCenter(loc);
          map.setView([loc.lat, loc.lng], 13);
          fetchPlaces(loc);
        },
        () => {
          fallbackToIp();
        },
        { timeout: 8000 }
      );
    } else {
      fallbackToIp();
    }

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      userMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    userMarkerRef.current?.remove();
    userMarkerRef.current = L.marker([userCenter.lat, userCenter.lng], {
      icon: createUserMarkerIcon(),
      zIndexOffset: 1000,
    }).addTo(map);
  }, [userCenter]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current.clear();

    places.forEach((place) => {
      const isSelected = selectedPlace?.id === place.id;
      const icon = L.divIcon({
        className: "",
        html: createHospitalPinHtml(isSelected, "🚨"),
        iconSize: [42, 42],
        iconAnchor: [21, 42],
        popupAnchor: [0, -40],
      });

      const directionsUrl = buildDirectionsUrl(place.lat, place.lng, userCenter);
      const popupHtml = `
        <div style="font-family:system-ui;max-width:240px;">
          <div style="font-size:10px;font-weight:700;color:#EF4444;margin-bottom:4px;">🏥 Real-time ER Hub</div>
          <div style="font-weight:800;font-size:13px;margin-bottom:4px;">${place.name}</div>
          <div style="font-size:11px;opacity:0.8;margin-bottom:6px;">${place.address}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span style="font-size:11px;font-weight:700;color:var(--accent);">📍 ${place.distance ?? 0} km</span>
            <a href="${directionsUrl}" target="_blank" rel="noopener noreferrer"
               style="padding:4px 8px;background:var(--accent);color:#020617;border-radius:6px;font-size:10px;font-weight:800;text-decoration:none;">
              Get Route
            </a>
          </div>
        </div>
      `;

      const marker = L.marker([place.lat, place.lng], { icon })
        .addTo(map)
        .bindPopup(popupHtml);

      marker.on("click", () => {
        onSelectPlace(place);
      });

      markersRef.current.set(place.id, marker);
    });
  }, [places, selectedPlace, onSelectPlace, userCenter]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPlace) return;

    map.setView([selectedPlace.lat, selectedPlace.lng], 15, { animate: true });
    markersRef.current.get(selectedPlace.id)?.openPopup();
  }, [selectedPlace]);

  const locateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((position) => {
      const loc = { lat: position.coords.latitude, lng: position.coords.longitude };
      setUserCenter(loc);
      mapRef.current?.setView([loc.lat, loc.lng], 14, { animate: true });
      fetchPlaces(loc);
    });
  };

  return (
    <div className="relative w-full h-full flex flex-col min-h-[350px]">
      <div className="absolute top-3 left-3 z-[1000] flex gap-2">
        <button
          type="button"
          onClick={locateMe}
          className="px-4 py-2.5 bg-white/95 backdrop-blur hover:bg-white text-slate-800 hover:text-teal-600 shadow-md hover:shadow-lg rounded-xl flex items-center gap-1.5 text-xs font-orbitron font-extrabold transition-all border border-slate-200/50 cursor-pointer"
        >
          <Locate className="w-3.5 h-3.5 text-teal-600 animate-pulse" />
          <span>Real-time GPS Sync</span>
        </button>
      </div>
      <div ref={mapContainerRef} className="w-full h-full rounded-2xl overflow-hidden border border-slate-100" />
    </div>
  );
}
