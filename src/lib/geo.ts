export type LatLng = { lat: number; lng: number };

const EARTH_RADIUS_METERS = 6_371_000;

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
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
};

const GREAT_CIRCLE_STEP = toRadians(0.5);
const GREAT_CIRCLE_MAX_STEPS = 128;

export const greatCircleBetween = (from: LatLng, to: LatLng): LatLng[] => {
  const angle = haversineMeters(from, to) / EARTH_RADIUS_METERS;
  const sine = Math.sin(angle);
  if (angle <= GREAT_CIRCLE_STEP || sine < 1e-6 || Math.abs(to.lng - from.lng) > 180) {
    return [];
  }
  const fromLat = toRadians(from.lat);
  const fromLng = toRadians(from.lng);
  const toLat = toRadians(to.lat);
  const toLng = toRadians(to.lng);
  const steps = Math.min(GREAT_CIRCLE_MAX_STEPS, Math.ceil(angle / GREAT_CIRCLE_STEP));
  return Array.from({ length: steps - 1 }, (_, index) => {
    const ratio = (index + 1) / steps;
    const a = Math.sin((1 - ratio) * angle) / sine;
    const b = Math.sin(ratio * angle) / sine;
    const x = a * Math.cos(fromLat) * Math.cos(fromLng) + b * Math.cos(toLat) * Math.cos(toLng);
    const y = a * Math.cos(fromLat) * Math.sin(fromLng) + b * Math.cos(toLat) * Math.sin(toLng);
    const z = a * Math.sin(fromLat) + b * Math.sin(toLat);
    return {
      lat: (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI,
      lng: (Math.atan2(y, x) * 180) / Math.PI,
    };
  });
};

export type WorldPoint = { x: number; y: number };

const MAX_MERCATOR_LAT = 85.051_128_78;

export const fromWorld = ({ x, y }: WorldPoint): LatLng => ({
  lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
  lng: x * 360 - 180,
});

export const toWorld = ({ lat, lng }: LatLng): WorldPoint => {
  const sin = Math.sin(toRadians(Math.min(MAX_MERCATOR_LAT, Math.max(-MAX_MERCATOR_LAT, lat))));
  return {
    x: (lng + 180) / 360,
    y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI),
  };
};
