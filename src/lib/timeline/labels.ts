import type { SemanticType } from "#/lib/timeline/types";

const ACTIVITY_LABELS: Record<string, string> = {
  CYCLING: "自転車",
  FLYING: "飛行機",
  GAP: "記録なし",
  IN_BUS: "バス",
  IN_FERRY: "フェリー",
  IN_PASSENGER_VEHICLE: "車",
  IN_SUBWAY: "地下鉄",
  IN_TRAIN: "電車",
  IN_TRAM: "路面電車",
  IN_VEHICLE: "乗り物",
  MOTORCYCLING: "バイク",
  RUNNING: "ランニング",
  SAILING: "船",
  SKIING: "スキー",
  STILL: "静止",
  UNKNOWN: "不明",
  WALKING: "徒歩",
};

export const activityLabel = (type: string) => ACTIVITY_LABELS[type] ?? type;

const ACTIVITY_COLORS: Record<string, string> = {
  CYCLING: "#2f9e44",
  FLYING: "#7048e8",
  IN_BUS: "#e8590c",
  IN_PASSENGER_VEHICLE: "#c92a2a",
  IN_SUBWAY: "#1971c2",
  IN_TRAIN: "#1864ab",
  RUNNING: "#5c940d",
  WALKING: "#2b8a3e",
};

export const activityColor = (type: string) => ACTIVITY_COLORS[type] ?? "#868e96";

export const SEMANTIC_LABELS: Partial<Record<SemanticType, string>> = {
  HOME: "自宅",
  WORK: "職場",
};
