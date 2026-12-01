import {
  formatDistance,
  formatDuration,
  formatTime,
  periodLabel,
  timeZoneName,
  toDateKey,
} from "#/lib/date";
import { roundLatLng } from "#/lib/geo";
import { activityLabel } from "#/lib/timeline/labels";
import {
  aggregateByPeriod,
  filterByRange,
  placeKey,
  rankPlaces,
  summarize,
} from "#/lib/timeline/stats";

import type { Granularity } from "#/lib/date";
import type { LatLng } from "#/lib/geo";
import type { DateRange, PlaceStats } from "#/lib/timeline/stats";
import type { TimelineEntry, Visit } from "#/lib/timeline/types";

export type ExportOptions = {
  range: DateRange;
  granularity: Granularity;
  format: "json" | "markdown";
  includePeriodStats: boolean;
  topPlaceCount: number;
  includeVisits: boolean;
  includeActivities: boolean;
  includePaths: boolean;
  includeCoordinates: boolean;
  /** 座標の小数点以下の桁数 */
  coordinateDigits: number;
  /** 旧形式に含まれる場所の名前・住所を出力するか */
  includePlaceNames: boolean;
  /** 自宅・職場と判定された場所の座標と名前を伏せる */
  maskHomeWork: boolean;
  timePrecision: "hour" | "minute";
  /** これより短い滞在は訪問一覧から除く (分) */
  minStayMinutes: number;
};

export const defaultExportOptions = (range: DateRange): ExportOptions => ({
  coordinateDigits: 2,
  format: "markdown",
  granularity: "day",
  includeActivities: false,
  includeCoordinates: false,
  includePaths: false,
  includePeriodStats: true,
  includePlaceNames: false,
  includeVisits: false,
  maskHomeWork: true,
  minStayMinutes: 10,
  range,
  timePrecision: "hour",
  topPlaceCount: 5,
});

type ExportPlace = {
  id: string;
  label?: string;
  type?: "自宅" | "職場";
  coordinates?: [number, number];
  visits: number;
  stay: string;
};

type ExportDocument = {
  description: string;
  period: DateRange;
  timeZone: string;
  total: { visits: number; stay: string; move: string; distance: string };
  periods?: {
    period: string;
    visits: number;
    places: number;
    stay: string;
    move: string;
    distance: string;
    modes: Record<string, string>;
  }[];
  topPlaces?: ExportPlace[];
  visits?: { date: string; start: string; end: string; duration: string; place: string }[];
  moves?: {
    date: string;
    start: string;
    end: string;
    mode: string;
    distance: string;
    from?: [number, number];
    to?: [number, number];
    path?: [number, number][];
  }[];
};

const typeLabel = (place: Pick<PlaceStats, "semanticType">) =>
  place.semanticType === "HOME" ? "自宅" : place.semanticType === "WORK" ? "職場" : undefined;

const isMasked = (options: ExportOptions, place: Pick<PlaceStats, "semanticType">) =>
  options.maskHomeWork && place.semanticType !== "OTHER";

const coordinates = (point: LatLng, options: ExportOptions): [number, number] => {
  const rounded = roundLatLng(point, options.coordinateDigits);
  return [rounded.lat, rounded.lng];
};

/** 丸めた結果、同じ座標が続く点を省く */
const dedupePath = (points: [number, number][]) =>
  points.filter(
    (point, index) =>
      index === 0 || point[0] !== points[index - 1]?.[0] || point[1] !== points[index - 1]?.[1],
  );

/** 自宅・職場を伏せる場合、その付近の座標を移動データからも出さない */
const isNearMaskedPlace = (point: LatLng, masked: LatLng[]) =>
  masked.some(
    (place) => Math.abs(place.lat - point.lat) < 0.005 && Math.abs(place.lng - point.lng) < 0.005,
  );

export const buildExportDocument = (
  entries: TimelineEntry[],
  options: ExportOptions,
): ExportDocument => {
  const filtered = filterByRange(entries, options.range);
  const periods = aggregateByPeriod(filtered, options.granularity);
  const total = summarize(periods);
  const places = rankPlaces(filtered);
  const placesByKey = new Map(places.map((place) => [place.key, place]));
  const maskedLocations = places
    .filter((place) => isMasked(options, place))
    .map((place) => place.location);

  const placeName = (place: PlaceStats) => {
    const type = typeLabel(place);
    if (isMasked(options, place)) {
      return type ?? place.alias;
    }
    const name = options.includePlaceNames ? place.name : undefined;
    const parts = [place.alias, type, name].filter(Boolean);
    const base = parts.join(" ");
    return options.includeCoordinates
      ? `${base} (${coordinates(place.location, options).join(", ")})`
      : base;
  };

  const document: ExportDocument = {
    description:
      "Google マップのタイムラインから集計した移動履歴。場所は滞在時間の長い順に P1, P2... の匿名 ID で表す。",
    period: options.range,
    timeZone: timeZoneName(),
    total: {
      distance: formatDistance(total.distanceMeters),
      move: formatDuration(total.moveMs),
      stay: formatDuration(total.stayMs),
      visits: total.visitCount,
    },
  };

  if (options.includePeriodStats) {
    document.periods = periods.map((period) => ({
      distance: formatDistance(period.distanceMeters),
      modes: Object.fromEntries(
        Object.entries(period.byActivity)
          .toSorted(([, a], [, b]) => b.distanceMeters - a.distanceMeters)
          .map(([type, totals]) => [activityLabel(type), formatDistance(totals.distanceMeters)]),
      ),
      move: formatDuration(period.moveMs),
      period: periodLabel(period.key, options.granularity),
      places: period.uniquePlaceCount,
      stay: formatDuration(period.stayMs),
      visits: period.visitCount,
    }));
  }

  if (options.topPlaceCount > 0) {
    document.topPlaces = places.slice(0, options.topPlaceCount).map((place) => {
      const item: ExportPlace = {
        id: place.alias,
        stay: formatDuration(place.stayMs),
        visits: place.visitCount,
      };
      const type = typeLabel(place);
      if (type) {
        item.type = type;
      }
      if (!isMasked(options, place)) {
        if (options.includePlaceNames && place.name) {
          item.label = place.name;
        }
        if (options.includeCoordinates) {
          item.coordinates = coordinates(place.location, options);
        }
      }
      return item;
    });
  }

  if (options.includeVisits) {
    document.visits = filtered
      .filter(
        (entry): entry is Visit =>
          entry.kind === "visit" && entry.end - entry.start >= options.minStayMinutes * 60_000,
      )
      .map((visit) => {
        const place = placesByKey.get(placeKey(visit));
        return {
          date: toDateKey(visit.start),
          duration: formatDuration(visit.end - visit.start),
          end: formatTime(visit.end, options.timePrecision),
          place: place ? placeName(place) : "不明",
          start: formatTime(visit.start, options.timePrecision),
        };
      });
  }

  if (options.includeActivities) {
    document.moves = filtered
      .filter((entry) => entry.kind === "activity")
      .map((activity) => {
        const move: NonNullable<ExportDocument["moves"]>[number] = {
          date: toDateKey(activity.start),
          distance: formatDistance(activity.distanceMeters),
          end: formatTime(activity.end, options.timePrecision),
          mode: activityLabel(activity.activityType),
          start: formatTime(activity.start, options.timePrecision),
        };
        if (options.includeCoordinates) {
          if (!isNearMaskedPlace(activity.from, maskedLocations)) {
            move.from = coordinates(activity.from, options);
          }
          if (!isNearMaskedPlace(activity.to, maskedLocations)) {
            move.to = coordinates(activity.to, options);
          }
          if (options.includePaths && activity.path.length > 0) {
            move.path = dedupePath(
              activity.path
                .filter((point) => !isNearMaskedPlace(point, maskedLocations))
                .map((point) => coordinates(point, options)),
            );
          }
        }
        return move;
      });
  }

  return document;
};

const markdownTable = (headers: string[], rows: (number | string)[][]) =>
  [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");

const toMarkdown = (document: ExportDocument) => {
  const lines: string[] = [
    `# 移動履歴 (${document.period.from} 〜 ${document.period.to})`,
    "",
    document.description,
    `タイムゾーン: ${document.timeZone}`,
    "",
    "## 合計",
    "",
    `- 訪問: ${document.total.visits} 件 / 滞在 ${document.total.stay}`,
    `- 移動: ${document.total.distance} / ${document.total.move}`,
  ];
  if (document.periods) {
    lines.push(
      "",
      "## 期間別",
      "",
      markdownTable(
        ["期間", "訪問", "場所数", "滞在", "移動時間", "移動距離", "移動手段"],
        document.periods.map((period) => [
          period.period,
          period.visits,
          period.places,
          period.stay,
          period.move,
          period.distance,
          Object.entries(period.modes)
            .map(([mode, distance]) => `${mode} ${distance}`)
            .join(", ") || "-",
        ]),
      ),
    );
  }
  if (document.topPlaces && document.topPlaces.length > 0) {
    lines.push(
      "",
      "## よく滞在した場所",
      "",
      markdownTable(
        ["ID", "種別", "名前", "座標", "訪問回数", "滞在"],
        document.topPlaces.map((place) => [
          place.id,
          place.type ?? "-",
          place.label ?? "-",
          place.coordinates?.join(", ") ?? "-",
          place.visits,
          place.stay,
        ]),
      ),
    );
  }
  if (document.visits) {
    lines.push("", "## 滞在");
    let currentDate = "";
    for (const visit of document.visits) {
      if (visit.date !== currentDate) {
        currentDate = visit.date;
        lines.push("", `### ${currentDate}`, "");
      }
      lines.push(`- ${visit.start}〜${visit.end} (${visit.duration}) ${visit.place}`);
    }
  }
  if (document.moves) {
    lines.push("", "## 移動");
    let currentDate = "";
    for (const move of document.moves) {
      if (move.date !== currentDate) {
        currentDate = move.date;
        lines.push("", `### ${currentDate}`, "");
      }
      const route =
        move.from || move.to
          ? ` ${move.from?.join(",") ?? "(非公開)"} → ${move.to?.join(",") ?? "(非公開)"}`
          : "";
      lines.push(`- ${move.start}〜${move.end} ${move.mode} ${move.distance}${route}`);
      if (move.path && move.path.length > 0) {
        lines.push(`  - 経路: ${move.path.map((point) => point.join(",")).join(" ")}`);
      }
    }
  }
  return `${lines.join("\n")}\n`;
};

export const renderExport = (entries: TimelineEntry[], options: ExportOptions) => {
  const document = buildExportDocument(entries, options);
  return options.format === "json"
    ? `${JSON.stringify(document, null, 2)}\n`
    : toMarkdown(document);
};
