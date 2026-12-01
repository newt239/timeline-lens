export type LatLng = { lat: number; lng: number };

const EARTH_RADIUS_METERS = 6_371_000;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const isValidLatLng = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/**
 * タイムラインの各形式の座標表現を LatLng に変換する
 *
 * - 新形式 (Android): `"35.6812°, 139.7671°"`
 * - 新形式 (iOS): `"geo:35.6812,139.7671"`
 * - 旧形式 (Takeout): `{ latitudeE7: 356812000, longitudeE7: 1397671000 }`
 */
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

/** 2点間の大円距離 (メートル) */
export const haversineMeters = (a: LatLng, b: LatLng) => {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
};

/** 小数点以下 digits 桁に丸める。桁数ごとの目安は 2 桁 ≒ 1km、3 桁 ≒ 100m、4 桁 ≒ 10m */
export const roundLatLng = ({ lat, lng }: LatLng, digits: number): LatLng => {
  const factor = 10 ** digits;
  return { lat: Math.round(lat * factor) / factor, lng: Math.round(lng * factor) / factor };
};
