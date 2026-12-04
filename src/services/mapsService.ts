import L from "leaflet";

export interface ClinicalHospitalResult {
  id: number;
  name: string;
  lat: number;
  lng: number;
  type: string;
  phone?: string;
  website?: string;
  address?: string;
  distance?: number;
  rating: number;
  reviews: number;
  open: boolean;
}

export interface NearbyHospitalsResponse {
  hospitals: ClinicalHospitalResult[];
  usedRadius: number;
  expandedRadius: boolean;
}

const PRIMARY_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const FALLBACK_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";

export function attachClinicalTileLayer(map: L.Map, maxZoom = 19): L.TileLayer {
  const layer = L.tileLayer(PRIMARY_TILE_URL, { maxZoom });

  let switchedToFallback = false;
  layer.on("tileerror", (ev: L.TileErrorEvent) => {
    const tile = ev.tile;
    if (tile && !tile.dataset.fallbackTried) {
      tile.dataset.fallbackTried = "1";
      const coords = ev.coords;
      if (coords) {
        tile.src = FALLBACK_TILE_URL.replace("{z}", String(coords.z))
          .replace("{x}", String(coords.x))
          .replace("{y}", String(coords.y));
      }
    }
    if (!switchedToFallback) {
      switchedToFallback = true;
      layer.setUrl(FALLBACK_TILE_URL);
    }
  });

  layer.addTo(map);
  return layer;
}

export async function fetchNearbyHospitals(params: {
  lat: number;
  lng: number;
  radius: number;
  overpassFilter?: string;
  fallbackTerm?: string;
}): Promise<NearbyHospitalsResponse> {
  const resp = await fetch("/api/nearby-hospitals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!resp.ok) {
    throw new Error(`Hospital search failed (${resp.status})`);
  }
  return await resp.json();
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 3500): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function reverseGeocodeCoords(lat: number, lng: number): Promise<string> {
  try {
    const data = await fetchJsonWithTimeout(`/api/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`, 4500);
    return typeof data?.label === "string" ? data.label : "";
  } catch {
    return "";
  }
}

export async function fetchApproximateLocation(): Promise<{
  lat: number;
  lng: number;
  label: string;
  approximate: boolean;
}> {
  // Query directly from the user's browser first so providers inspect the user's real public IP,
  // avoiding shared datacenter / ISP proxy routing from serverless functions.
  const clientProviders = [
    async () => {
      const data = await fetchJsonWithTimeout("https://get.geojs.io/v1/ip/geo.json");
      const lat = parseFloat(data?.latitude);
      const lng = parseFloat(data?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const label = [data.city, data.region, data.country].filter(Boolean).join(", ");
      return { lat, lng, label: label || "Detected Area", approximate: true };
    },
    async () => {
      const data = await fetchJsonWithTimeout("https://ipwho.is/");
      if (!data?.success || typeof data.latitude !== "number" || typeof data.longitude !== "number") return null;
      const label = [data.city, data.region, data.country].filter(Boolean).join(", ");
      return { lat: data.latitude, lng: data.longitude, label: label || "Detected Area", approximate: true };
    },
    async () => {
      const data = await fetchJsonWithTimeout("https://freeipapi.com/api/json");
      const lat = Number(data?.latitude);
      const lng = Number(data?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
      const label = [data.cityName, data.regionName, data.countryName].filter(Boolean).join(", ");
      return { lat, lng, label: label || "Detected Area", approximate: true };
    },
    async () => {
      const data = await fetchJsonWithTimeout("https://ipapi.co/json/");
      if (typeof data?.latitude !== "number" || typeof data?.longitude !== "number") return null;
      const label = [data.city, data.region, data.country_name].filter(Boolean).join(", ");
      return { lat: data.latitude, lng: data.longitude, label: label || "Detected Area", approximate: true };
    },
  ];

  for (const probe of clientProviders) {
    try {
      const resolved = await probe();
      if (resolved) return resolved;
    } catch {
      // try next client IP provider
    }
  }

  const resp = await fetch("/api/ip-location");
  if (!resp.ok) {
    throw new Error("Approximate location lookup failed");
  }
  return await resp.json();
}

function getBrowserPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

export interface DetectedLocationResult {
  lat: number;
  lng: number;
  label: string;
  approximate: boolean;
  accuracyMeters?: number;
  fallbackReason?: string;
}

/**
 * Multi-stage location detector:
 * 1. Exact high-accuracy device GPS/Wi-Fi (fresh, non-stale)
 * 2. Standard network geolocation retry on timeout
 * 3. Direct client-side IP geolocation (never hardcoded to any single city)
 */
export async function detectUserCoordinates(): Promise<DetectedLocationResult> {
  let reason = "Browser GPS is unavailable.";

  if (typeof navigator !== "undefined" && navigator.geolocation) {
    try {
      const pos = await getBrowserPosition({
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      });
      const area = await reverseGeocodeCoords(pos.coords.latitude, pos.coords.longitude);
      const acc = Math.round(pos.coords.accuracy || 0);
      return {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        label: area ? `Live GPS: ${area}` : `Live GPS (±${acc}m)`,
        approximate: false,
        accuracyMeters: acc,
      };
    } catch (err: any) {
      if (err?.code === 1) {
        reason = "Location permission was denied in your browser.";
      } else {
        // Retry once with standard network/Wi-Fi positioning if GPS fix timed out
        try {
          const pos = await getBrowserPosition({
            enableHighAccuracy: false,
            timeout: 7000,
            maximumAge: 30000,
          });
          const area = await reverseGeocodeCoords(pos.coords.latitude, pos.coords.longitude);
          const acc = Math.round(pos.coords.accuracy || 0);
          return {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            label: area ? `Device Location: ${area}` : `Device Location (±${acc}m)`,
            approximate: acc > 5000,
            accuracyMeters: acc,
          };
        } catch (err2: any) {
          reason =
            err2?.code === 1
              ? "Location permission was denied in your browser."
              : "Could not obtain a GPS fix from your device.";
        }
      }
    }
  }

  const approx = await fetchApproximateLocation();
  return {
    lat: approx.lat,
    lng: approx.lng,
    label: `${approx.label} (Approx. Network IP)`,
    approximate: true,
    fallbackReason: reason,
  };
}

export async function geocodeLocationQuery(
  query: string
): Promise<{ lat: number; lng: number; displayName: string }[]> {
  const resp = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`);
  if (!resp.ok) {
    throw new Error("Location lookup failed");
  }
  const data = await resp.json();
  return data.results || [];
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function buildDirectionsUrl(
  toLat: number,
  toLng: number,
  from?: { lat: number; lng: number } | null
): string {
  if (from) {
    return `https://www.openstreetmap.org/directions?from=${from.lat},${from.lng}&to=${toLat},${toLng}`;
  }
  return `https://www.openstreetmap.org/?mlat=${toLat}&mlon=${toLng}#map=16/${toLat}/${toLng}`;
}
