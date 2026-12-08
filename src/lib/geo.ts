export type LatLng = { lat: number; lng: number };

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const isValidLatLng = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

export const parseLatLng = (value: unknown): LatLng | undefined => {
  if (typeof value === "string") {
    const match = /(-?\d+(?:\.\d+)?)°?\s*,\s*(-?\d+(?:\.\d+)?)/u.exec(value.replace(/^geo:/u, ""));
    if (!match) {
      return undefined;
    }
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    return isValidLatLng(lat, lng) ? { lat, lng } : undefined;
  }
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    const latE7 = record.latitudeE7 ?? record.latE7;
    const lngE7 = record.longitudeE7 ?? record.lngE7;
    if (typeof latE7 === "number" && typeof lngE7 === "number") {
      const lat = latE7 / 1e7;
      const lng = lngE7 / 1e7;
      return isValidLatLng(lat, lng) ? { lat, lng } : undefined;
    }
    if (typeof record.latLng === "string") {
      return parseLatLng(record.latLng);
    }
  }
  return undefined;
};

export const haversineMeters = (a: LatLng, b: LatLng) => {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
};

export type WorldPoint = { x: number; y: number };

const MAX_MERCATOR_LAT = 85.051_128_78;

export const toWorld = ({ lat, lng }: LatLng): WorldPoint => {
  const sin = Math.sin(toRadians(Math.min(MAX_MERCATOR_LAT, Math.max(-MAX_MERCATOR_LAT, lat))));
  return {
    x: (lng + 180) / 360,
    y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI),
  };
};

export const fromWorld = ({ x, y }: WorldPoint): LatLng => ({
  lat: (Math.atan(Math.exp(Math.PI * (1 - 2 * y))) * 360) / Math.PI - 90,
  lng: x * 360 - 180,
});
