import type { LatLng } from "#/lib/geo";

export type SemanticType = "HOME" | "WORK" | "OTHER";

export type Visit = {
  kind: "visit";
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
  activityType: string;
  path: LatLng[];
};

export type TrackPath = {
  kind: "path";
  start: number;
  end: number;
  points: LatLng[];
  times: number[];
};

export type TimelineEntry = Activity | TrackPath | Visit;

export type TimelineFormat = "legacy" | "ondevice-android" | "ondevice-ios";

export type RecordGroup = "root" | "semanticSegments" | "timelineObjects" | "rawSignals";

export type RawRecord = {
  group: RecordGroup;
  start: number;
  end: number;
  data: unknown;
};
