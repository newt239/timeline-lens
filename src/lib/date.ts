export type DateRange = { from: string; to: string };

export type Granularity = "day" | "week" | "month";

export type ValueUnit = { value: string; unit: string };

const pad = (value: number) => String(value).padStart(2, "0");

const splitDateKey = (key: string) => {
  const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
  return { day, month, year };
};

export const toDateKey = (time: number | Date) => {
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const dateOfKey = (key: string, dayOffset = 0) => {
  const { day, month, year } = splitDateKey(key);
  return new Date(year, month - 1, day + dayOffset);
};

export const rangeBounds = ({ from, to }: DateRange) => ({
  end: dateOfKey(to, 1).getTime(),
  start: dateOfKey(from).getTime(),
});

export const toPeriodKey = (time: number, granularity: Granularity) => {
  const date = new Date(time);
  if (granularity === "month") {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
  }
  if (granularity === "week") {
    return toDateKey(
      new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7)),
    );
  }
  return toDateKey(date);
};

export const periodRange = (key: string, granularity: Granularity): DateRange => {
  if (granularity === "month") {
    const { month, year } = splitDateKey(key);
    return { from: `${key}-01`, to: toDateKey(new Date(year, month, 0)) };
  }
  if (granularity === "week") {
    return { from: key, to: toDateKey(dateOfKey(key, 6)) };
  }
  return { from: key, to: key };
};

const startBefore = (to: string, shortcut: "day" | "month" | "year") => {
  const { day, month, year } = splitDateKey(to);
  return shortcut === "day"
    ? to
    : toDateKey(
        shortcut === "month"
          ? new Date(year, month - 2, day + 1)
          : new Date(year - 1, month - 1, day + 1),
      );
};

export const shortcutRange = (
  fullRange: DateRange,
  shortcut: "day" | "month" | "year",
): DateRange => {
  const start = startBefore(fullRange.to, shortcut);
  return { from: start > fullRange.from ? start : fullRange.from, to: fullRange.to };
};

export const isWithinMonth = ({ from, to }: DateRange) => from >= startBefore(to, "month");

export const isWithinYear = ({ from, to }: DateRange) => from >= startBefore(to, "year");

const isDateKey = (value: string | null): value is string =>
  value !== null && toDateKey(dateOfKey(value)) === value;

export const parseRange = (from: string | null, to: string | null, fullRange: DateRange) =>
  isDateKey(from) && isDateKey(to) && fullRange.from <= from && from <= to && to <= fullRange.to
    ? { from, to }
    : shortcutRange(fullRange, "month");

const formatDateKey = (key: string, withYear = true) => {
  const { day, month, year } = splitDateKey(key);
  return withYear ? `${year}年${month}月${day}日` : `${month}月${day}日`;
};

export const formatDate = (time: number) => formatDateKey(toDateKey(time));

export const formatRange = ({ from, to }: DateRange) =>
  `${formatDateKey(from)} 〜 ${formatDateKey(to, from.slice(0, 4) !== to.slice(0, 4))}`;

export const periodLabel = (key: string, granularity: Granularity) => {
  if (granularity === "month") {
    const { month, year } = splitDateKey(key);
    return `${year}年${month}月`;
  }
  return granularity === "week" ? `${formatDateKey(key)}の週` : formatDateKey(key);
};

export const axisLabel = (key: string, granularity: Granularity) =>
  granularity === "month" ? periodLabel(key, granularity) : formatDateKey(key, false);

export const shortPeriodLabel = (key: string, granularity: Granularity) => {
  if (granularity === "month") {
    return periodLabel(key, granularity);
  }
  const weekday = "日月火水木金土"[dateOfKey(key).getDay()] ?? "";
  return `${formatDateKey(key, false)}(${weekday})${granularity === "week" ? "〜" : ""}`;
};

export const { format: formatTime } = new Intl.DateTimeFormat("ja-JP", {
  hour: "2-digit",
  minute: "2-digit",
});

export type ClockPart = string | { digits: string };

const digitsOf = (value: number, length: number) => ({
  digits: String(value).padStart(length, " "),
});

export const clockParts = (time: number, showsTime: boolean): ClockPart[] => {
  const date = new Date(time);
  return [
    digitsOf(date.getFullYear(), 4),
    "年",
    digitsOf(date.getMonth() + 1, 2),
    "月",
    digitsOf(date.getDate(), 2),
    "日",
    ...(showsTime
      ? [" ", { digits: pad(date.getHours()) }, ":", { digits: pad(date.getMinutes()) }]
      : []),
  ];
};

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

const joinParts = (parts: ValueUnit[]) =>
  parts.map(({ unit, value }) => `${value}${unit}`).join("");

export const formatDistance = (meters: number) => joinParts(distanceParts(meters));

export const formatDuration = (ms: number) => joinParts(durationParts(ms));
