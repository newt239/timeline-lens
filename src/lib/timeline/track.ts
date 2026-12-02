import type { LatLng } from "#/lib/geo";
import type { Activity, TimelineEntry } from "#/lib/timeline/types";

export type Track = { points: LatLng[]; times: number[] };

const evenTimes = (count: number, start: number, end: number) =>
  Array.from({ length: count }, (_, index) =>
    count > 1 ? start + ((end - start) * index) / (count - 1) : start,
  );

export const buildTrack = (entries: TimelineEntry[]): Track => {
  const fixes: { point: LatLng; time: number }[] = [];
  for (const entry of entries) {
    if (entry.kind === "path") {
      entry.points.forEach((point, index) => {
        const time = entry.times[index];
        if (time !== undefined) {
          fixes.push({ point, time });
        }
      });
    }
  }
  fixes.sort((a, b) => a.time - b.time);
  return { points: fixes.map((fix) => fix.point), times: fixes.map((fix) => fix.time) };
};

const firstIndexAtOrAbove = (values: number[], target: number) => {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if ((values[middle] ?? 0) < target) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
};

export const activityTrack = (activity: Activity, track: Track): Track => {
  if (activity.path.length > 0) {
    const points = [activity.from, ...activity.path, activity.to];
    return { points, times: evenTimes(points.length, activity.start, activity.end) };
  }
  const from = firstIndexAtOrAbove(track.times, activity.start);
  const to = firstIndexAtOrAbove(track.times, activity.end + 1);
  return {
    points: [activity.from, ...track.points.slice(from, to), activity.to],
    times: [activity.start, ...track.times.slice(from, to), activity.end],
  };
};
