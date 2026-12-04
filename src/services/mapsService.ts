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

export async function fetchApproximateLocation(): Promise<{
  lat: number;
  lng: number;
  label: string;
  approximate: boolean;
}> {
  const resp = await fetch("/api/ip-location");
  if (!resp.ok) {
    throw new Error("Approximate location lookup failed");
  }
  return await resp.json();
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
