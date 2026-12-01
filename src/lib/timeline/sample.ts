/** 動作確認用のサンプルデータ。Android の「タイムライン データをエクスポート」と同じ形式で、 東京近辺の架空の 3 週間分の滞在と移動を生成する。 */

type Place = { lat: number; lng: number; semanticType: string; placeId: string };

const PLACES: Place[] = [
  { lat: 35.6595, lng: 139.7005, placeId: "sample-home", semanticType: "INFERRED_HOME" },
  { lat: 35.6812, lng: 139.7671, placeId: "sample-work", semanticType: "INFERRED_WORK" },
  { lat: 35.6938, lng: 139.7034, placeId: "sample-cafe", semanticType: "UNKNOWN" },
  { lat: 35.7101, lng: 139.8107, placeId: "sample-park", semanticType: "UNKNOWN" },
  { lat: 35.6284, lng: 139.7387, placeId: "sample-gym", semanticType: "UNKNOWN" },
];

const pad = (value: number) => String(value).padStart(2, "0");

/** 日本時間の壁時計を UTC として持った Date を、+09:00 付きの ISO 文字列にする */
const isoWithOffset = (date: Date) =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:00.000+09:00`;

const latLngText = (lat: number, lng: number) => `${lat.toFixed(7)}°, ${lng.toFixed(7)}°`;

/** シード付きの擬似乱数 (mulberry32) */
const createRandom = (seed: number) => {
  let state = seed;
  return () => {
    state = (state + 0x6D_2B_79_F5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};

export const createSampleTimeline = (days = 21, startDate = new Date(2026, 10, 1)) => {
  const random = createRandom(239);
  const segments: unknown[] = [];

  const visit = (place: Place, start: Date, end: Date) => {
    segments.push({
      endTime: isoWithOffset(end),
      startTime: isoWithOffset(start),
      visit: {
        hierarchyLevel: 0,
        probability: 0.9,
        topCandidate: {
          placeId: place.placeId,
          placeLocation: { latLng: latLngText(place.lat, place.lng) },
          probability: 0.8,
          semanticType: place.semanticType,
        },
      },
    });
  };

  const move = (from: Place, to: Place, start: Date, end: Date) => {
    const distance = Math.hypot((to.lat - from.lat) * 111_000, (to.lng - from.lng) * 91_000);
    const type = distance < 1500 ? "WALKING" : random() < 0.8 ? "IN_TRAIN" : "IN_BUS";
    segments.push(
      {
        activity: {
          distanceMeters: Math.round(distance * 1.3),
          end: { latLng: latLngText(to.lat, to.lng) },
          probability: 0.9,
          start: { latLng: latLngText(from.lat, from.lng) },
          topCandidate: { probability: 0.8, type },
        },
        endTime: isoWithOffset(end),
        startTime: isoWithOffset(start),
      },
      {
        endTime: isoWithOffset(end),
        startTime: isoWithOffset(start),
        timelinePath: Array.from({ length: 6 }, (_, index) => {
          const ratio = index / 5;
          const jitter = (random() - 0.5) * 0.004;
          return {
            point: latLngText(
              from.lat + (to.lat - from.lat) * ratio + jitter,
              from.lng + (to.lng - from.lng) * ratio + jitter,
            ),
            time: isoWithOffset(
              new Date(start.getTime() + (end.getTime() - start.getTime()) * ratio),
            ),
          };
        }),
      },
    );
  };

  const [home, work, ...others] = PLACES as [Place, Place, ...Place[]];

  for (let day = 0; day < days; day++) {
    const base = new Date(
      Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + day),
    );
    const at = (hours: number) => new Date(base.getTime() + hours * 3_600_000);
    const isWeekend = base.getUTCDay() === 0 || base.getUTCDay() === 6;
    const outing = others[Math.floor(random() * others.length)] ?? home;

    if (isWeekend) {
      const leave = 10 + random() * 3;
      visit(home, at(0), at(leave));
      move(home, outing, at(leave), at(leave + 0.6));
      visit(outing, at(leave + 0.6), at(leave + 3.5));
      move(outing, home, at(leave + 3.5), at(leave + 4.1));
      visit(home, at(leave + 4.1), at(24));
    } else {
      const leave = 8 + random();
      const back = 18 + random() * 2;
      visit(home, at(0), at(leave));
      move(home, work, at(leave), at(leave + 0.7));
      visit(work, at(leave + 0.7), at(back));
      if (random() < 0.4) {
        move(work, outing, at(back), at(back + 0.4));
        visit(outing, at(back + 0.4), at(back + 1.5));
        move(outing, home, at(back + 1.5), at(back + 2.1));
        visit(home, at(back + 2.1), at(24));
      } else {
        move(work, home, at(back), at(back + 0.7));
        visit(home, at(back + 0.7), at(24));
      }
    }
  }

  return { semanticSegments: segments };
};
