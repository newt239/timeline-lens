import { formatDate, formatDuration, formatTime } from "#/lib/date";

export const TimeRange = ({ start, end }: { start: number; end: number }) => (
  <p className="tabular-nums">
    {formatDate(start)} {formatTime(start)}〜{formatTime(end)}
    <span className="ml-2 font-bold">{formatDuration(end - start)}</span>
  </p>
);
