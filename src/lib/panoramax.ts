export interface PinpointRealLocation {
  id: string;
  lat: number;
  lng: number;
  imageUrl: string;
  azimuth: number;
  nextItemUrl?: string;
  prevItemUrl?: string;
  regionHint: string;
  city?: string;
  country?: string;
  road?: string;
}

interface SearchZone {
  name: string;
  bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
}

// Regions with verified dense 360° Panoramax street-view coverage (100% free & keyless)
const GLOBAL_ZONES: SearchZone[] = [
  { name: "UK & Ireland", bbox: [-6.5, 50.0, 1.8, 57.5] },
  { name: "Northern France", bbox: [-4.5, 46.5, 5.5, 51.0] },
  { name: "Southern France", bbox: [-1.8, 42.5, 7.2, 46.5] },
  { name: "Spain & Portugal", bbox: [-9.5, 36.5, 3.2, 43.7] },
  { name: "Benelux & Germany", bbox: [3.2, 47.5, 14.5, 54.5] },
  { name: "Italy & Alps", bbox: [6.0, 38.0, 17.5, 47.5] },
  { name: "Scandinavia", bbox: [5.0, 55.5, 25.0, 65.5] },
  { name: "Central Europe", bbox: [13.0, 46.0, 24.0, 54.0] },
  { name: "US East & Midwest", bbox: [-90.0, 26.0, -70.0, 45.0] },
  { name: "US West Coast", bbox: [-124.5, 32.5, -104.0, 48.0] },
  { name: "Canada", bbox: [-123.5, 43.0, -70.0, 50.0] },
  { name: "Japan & Taiwan", bbox: [120.0, 22.0, 144.0, 43.0] },
  { name: "South America", bbox: [-75.0, -36.0, -35.0, 10.0] },
  { name: "Australia & New Zealand", bbox: [115.0, -43.5, 176.5, -24.0] },
];

// Hosts confirmed via live CORS probe to allow browser WebGL crossOrigin texture loading
const CORS_VERIFIED_HOSTS = new Set([
  "panoramax.openstreetmap.fr",
  "panoramax.ign.fr",
  "panoramax.osm.tw",
  "panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net",
  "panoramax.geo-libre.fr",
  "panoramax.lisbonne.fr",
  "api.panoramax.xyz",
]);

function isCorsSafeUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return u.protocol === "https:" && CORS_VERIFIED_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function randomSubBbox(bbox: [number, number, number, number]): [number, number, number, number] {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const spanLng = maxLng - minLng;
  const spanLat = maxLat - minLat;
  const w = spanLng * (0.25 + Math.random() * 0.35);
  const h = spanLat * (0.25 + Math.random() * 0.35);
  const startLng = minLng + Math.random() * Math.max(0.01, spanLng - w);
  const startLat = minLat + Math.random() * Math.max(0.01, spanLat - h);
  return [
    Number(startLng.toFixed(4)),
    Number(startLat.toFixed(4)),
    Number((startLng + w).toFixed(4)),
    Number((startLat + h).toFixed(4)),
  ];
}

function extractFeatureToLocation(f: any, regionHint: string): PinpointRealLocation | null {
  if (!f || !f.geometry?.coordinates) return null;
  const coords = f.geometry.coordinates;
  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const assets = f.assets || {};
  const candidateUrls = [assets.sd?.href, assets.hd?.href, assets.thumb?.href].filter(
    (u): u is string => typeof u === "string" && isCorsSafeUrl(u)
  );
  if (candidateUrls.length === 0) return null;

  const props = f.properties || {};
  const azimuthRaw = Number(props["view:azimuth"] ?? props["pers:yaw"] ?? 0);
  const azimuth = Number.isFinite(azimuthRaw) ? azimuthRaw : 0;

  const links: Array<{ rel?: string; href?: string }> = Array.isArray(f.links) ? f.links : [];
  const nextHref = links.find((l) => l.rel === "next" && typeof l.href === "string")?.href;
  const prevHref = links.find((l) => l.rel === "prev" && typeof l.href === "string")?.href;

  return {
    id: String(f.id || `${lat.toFixed(4)}-${lng.toFixed(4)}-${Math.random().toString(36).slice(2, 7)}`),
    lat,
    lng,
    imageUrl: candidateUrls[0],
    azimuth,
    nextItemUrl: nextHref,
    prevItemUrl: prevHref,
    regionHint,
  };
}

async function queryPanoramaxBbox(
  bbox: [number, number, number, number],
  regionHint: string
): Promise<PinpointRealLocation[]> {
  const url = `https://api.panoramax.xyz/api/search?bbox=${bbox.join(",")}&filter=${encodeURIComponent(
    "field_of_view=360"
  )}&limit=35`;
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return [];
    const data = await res.json();
    const features = Array.isArray(data?.features) ? data.features : [];
    const out: PinpointRealLocation[] = [];
    for (const f of features) {
      const loc = extractFeatureToLocation(f, regionHint);
      if (loc) out.push(loc);
    }
    return shuffleArray(out);
  } catch {
    return [];
  } finally {
    window.clearTimeout(t);
  }
}

async function fetchOneFromZone(zone: SearchZone): Promise<PinpointRealLocation[]> {
  // First attempt a randomized sub-bounding box inside the zone for true location variety
  const sub = await queryPanoramaxBbox(randomSubBbox(zone.bbox), zone.name);
  if (sub.length > 0) return sub;
  // Fallback to full zone bbox if sub-box had sparse coverage
  return queryPanoramaxBbox(zone.bbox, zone.name);
}

function tooClose(a: PinpointRealLocation, b: PinpointRealLocation): boolean {
  return Math.abs(a.lat - b.lat) < 0.3 && Math.abs(a.lng - b.lng) < 0.3;
}

export async function fetchRandomPinpointRounds(count = 5): Promise<PinpointRealLocation[]> {
  const zones = shuffleArray(GLOBAL_ZONES);
  const picked: PinpointRealLocation[] = [];
  const seenIds = new Set<string>();

  // Query zones in parallel waves until we have `count` genuinely random, distinct locations
  for (let offset = 0; offset < zones.length && picked.length < count; offset += 5) {
    const batch = zones.slice(offset, offset + 5);
    const results = await Promise.all(batch.map((z) => fetchOneFromZone(z)));
    for (const list of results) {
      for (const candidate of list) {
        if (seenIds.has(candidate.id)) continue;
        if (picked.some((p) => tooClose(p, candidate))) continue;
        seenIds.add(candidate.id);
        picked.push(candidate);
        break; // 1 location per region for wide geographic spread
      }
      if (picked.length >= count) break;
    }
  }

  // If any zone batch fell short (e.g. strict uniqueness), backfill from extra candidates
  if (picked.length < count) {
    const fallbackZone = zones[Math.floor(Math.random() * zones.length)];
    const extra = await queryPanoramaxBbox(fallbackZone.bbox, fallbackZone.name);
    for (const candidate of extra) {
      if (seenIds.has(candidate.id)) continue;
      seenIds.add(candidate.id);
      picked.push(candidate);
      if (picked.length >= count) break;
    }
  }

  if (picked.length === 0) {
    throw new Error("Could not reach free Panoramax 360° Street View servers right now.");
  }

  return shuffleArray(picked).slice(0, count);
}

export async function fetchReplacementPinpointRound(
  excludeIds: Set<string>
): Promise<PinpointRealLocation | null> {
  const zones = shuffleArray(GLOBAL_ZONES);
  for (const zone of zones.slice(0, 4)) {
    const candidates = await fetchOneFromZone(zone);
    const fresh = candidates.find((c) => !excludeIds.has(c.id));
    if (fresh) return fresh;
  }
  return null;
}

export async function stepAlongStreet(itemUrl: string, regionHint = "Street"): Promise<PinpointRealLocation | null> {
  if (!itemUrl || !itemUrl.startsWith("https://")) return null;
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(itemUrl, { signal: ctrl.signal });
    if (!res.ok) return null;
    const feature = await res.json();
    return extractFeatureToLocation(feature, regionHint);
  } catch {
    return null;
  } finally {
    window.clearTimeout(t);
  }
}

export async function reverseGeocodeNominatim(
  lat: number,
  lng: number
): Promise<{ city: string; country: string; road?: string }> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), 6000);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(
      5
    )}&lon=${lng.toFixed(5)}&accept-language=en`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error("nominatim error");
    const data = await res.json();
    const addr = data?.address || {};
    const city =
      addr.city ||
      addr.town ||
      addr.village ||
      addr.municipality ||
      addr.county ||
      addr.state ||
      "Unknown Area";
    const country = addr.country || "World";
    const road = addr.road || addr.pedestrian || addr.highway || undefined;
    return { city, country, road };
  } catch {
    return {
      city: `${lat.toFixed(2)}°, ${lng.toFixed(2)}°`,
      country: "Earth",
    };
  } finally {
    window.clearTimeout(t);
  }
}
