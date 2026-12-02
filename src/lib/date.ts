export type Granularity = "day" | "week" | "month";

const pad = (value: number) => String(value).padStart(2, "0");

export const toDateKey = (time: number | Date) => {
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const startOfDateKey = (key: string) => {
  const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
  return new Date(year, month - 1, day).getTime();
};

export const endOfDateKey = (key: string) => {
  const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
  return new Date(year, month - 1, day + 1).getTime();
};

export const toPeriodKey = (time: number, granularity: Granularity) => {
  const date = new Date(time);
  if (granularity === "month") {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
  }
  if (granularity === "week") {
    const offset = (date.getDay() + 6) % 7;
    return toDateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset));
  }
  return toDateKey(date);
};

export const periodRange = (key: string, granularity: Granularity) => {
  if (granularity === "month") {
    const [year = 0, month = 1] = key.split("-").map(Number);
    return { from: `${key}-01`, to: toDateKey(new Date(year, month, 0)) };
  }
  if (granularity === "week") {
    return { from: key, to: toDateKey(endOfDateKey(key) + 5 * 86_400_000) };
  }
  return { from: key, to: key };
};

export const periodLabel = (key: string, granularity: Granularity) =>
  granularity === "week" ? `${key} の週` : key;

const timeFormatter = new Intl.DateTimeFormat("ja-JP", { hour: "2-digit", minute: "2-digit" });

export const formatTime = (time: number, precision: "minute" | "hour" = "minute") => {
  if (precision === "hour") {
    return `${pad(new Date(time).getHours())}時台`;
  }
  return timeFormatter.format(time);
};

export const formatDuration = (ms: number) => {
  const totalMinutes = Math.round(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) {
    return `${minutes}分`;
  }
  return minutes === 0 ? `${hours}時間` : `${hours}時間${minutes}分`;
};

export const formatDistance = (meters: number) =>
  meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${Math.round(meters)}m`;

export const timeZoneName = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export type ValueUnit = { value: string; unit: string };

export const distanceParts = (meters: number): ValueUnit[] =>
  meters >= 1000
    ? [{ unit: "km", value: (meters / 1000).toLocaleString("ja-JP", { maximumFractionDigits: 1 }) }]
    : [{ unit: "m", value: String(Math.round(meters)) }];

export const durationParts = (ms: number): ValueUnit[] => {
  const totalMinutes = Math.round(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) {
    return [{ unit: "分", value: String(minutes) }];
  }
  return [
    { unit: "時間", value: hours.toLocaleString("ja-JP") },
    ...(minutes === 0 ? [] : [{ unit: "分", value: String(minutes) }]),
  ];
};

export const recentRange = (fromKey: string, toKey: string, days: number) => {
  const start = toDateKey(endOfDateKey(toKey) - days * 86_400_000);
  return { from: start > fromKey ? start : fromKey, to: toKey };
};

const shortDayFormatter = new Intl.DateTimeFormat("ja-JP", {
  day: "numeric",
  month: "numeric",
  weekday: "short",
});

export const shortPeriodLabel = (key: string, granularity: Granularity) => {
  if (granularity === "month") {
    const [year, month] = key.split("-");
    return `${year}年${Number(month)}月`;
  }
  const label = shortDayFormatter.format(startOfDateKey(key));
  return granularity === "week" ? `${label}〜` : label;
};
