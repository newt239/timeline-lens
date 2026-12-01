import type { LatLng } from "#/lib/geo";

/** 自宅・職場など Google が付与する場所の種別。プライバシー保護のマスキングに使う */
export type SemanticType = "HOME" | "WORK" | "OTHER";

export type Visit = {
  kind: "visit";
  /** Epoch ミリ秒 */
  start: number;
  end: number;
  location: LatLng;
  placeId?: string;
  name?: string;
  address?: string;
  semanticType: SemanticType;
};

export type Activity = {
  kind: "activity";
  start: number;
  end: number;
  from: LatLng;
  to: LatLng;
  distanceMeters: number;
  /** IN_PASSENGER_VEHICLE などの大文字スネークケースに正規化した移動手段 */
  activityType: string;
  path: LatLng[];
};

/** 新形式で移動・滞在とは別に記録される位置の軌跡 */
export type TrackPath = {
  kind: "path";
  start: number;
  end: number;
  points: LatLng[];
};

export type TimelineEntry = Activity | TrackPath | Visit;

export type TimelineFormat = "legacy" | "ondevice-android" | "ondevice-ios";
