type KeyRow = { key: string; description: string; example?: string };

export type KeySection = { id: string; title: string; source: string; rows: KeyRow[] };

export const KEY_SECTIONS: KeySection[] = [
  {
    id: "semantic-segments",
    rows: [
      {
        description: "区間の開始時刻。ISO 8601 形式で、時差を含む",
        example: "2026-11-02T09:00:00.000+09:00",
        key: "startTime",
      },
      { description: "区間の終了時刻", example: "2026-11-02T09:45:00.000+09:00", key: "endTime" },
      {
        description: "開始時刻の UTC からの時差 (分)",
        example: "540",
        key: "startTimeTimezoneUtcOffsetMinutes",
      },
      {
        description: "終了時刻の UTC からの時差 (分)",
        example: "540",
        key: "endTimeTimezoneUtcOffsetMinutes",
      },
      { description: "滞在の情報。この区間が滞在のときだけある", key: "visit" },
      {
        description: "場所の階層。0 が最も外側で、建物の中の店などは 1 以上",
        example: "0",
        key: "visit.hierarchyLevel",
      },
      { description: "滞在と判定した確からしさ (0〜1)", example: "0.82", key: "visit.probability" },
      {
        description: "時刻を特定できない滞在かどうか",
        example: "true",
        key: "visit.isTimelessVisit",
      },
      { description: "滞在先の最有力候補", key: "visit.topCandidate" },
      {
        description: "Google マップの Place ID。場所の名前や住所を引ける",
        example: "ChIJ…",
        key: "visit.topCandidate.placeId",
      },
      {
        description:
          "場所の種類。HOME / WORK / INFERRED_HOME / INFERRED_WORK / SEARCHED_ADDRESS / UNKNOWN など",
        example: "INFERRED_HOME",
        key: "visit.topCandidate.semanticType",
      },
      {
        description: "その候補である確からしさ (0〜1)",
        example: "0.71",
        key: "visit.topCandidate.probability",
      },
      {
        description: "場所の座標 (緯度, 経度)",
        example: "35.6812000°, 139.7671000°",
        key: "visit.topCandidate.placeLocation.latLng",
      },
      { description: "移動の情報。この区間が移動のときだけある", key: "activity" },
      {
        description: "移動を始めた地点の座標",
        example: "35.6812000°, 139.7671000°",
        key: "activity.start.latLng",
      },
      {
        description: "移動を終えた地点の座標",
        example: "35.4437000°, 139.6380000°",
        key: "activity.end.latLng",
      },
      { description: "移動距離 (m)", example: "28400.5", key: "activity.distanceMeters" },
      {
        description: "移動と判定した確からしさ (0〜1)",
        example: "0.95",
        key: "activity.probability",
      },
      {
        description:
          "移動手段。WALKING / IN_PASSENGER_VEHICLE / IN_TRAIN / IN_BUS / IN_SUBWAY / CYCLING / FLYING など",
        example: "IN_PASSENGER_VEHICLE",
        key: "activity.topCandidate.type",
      },
      {
        description: "その移動手段である確からしさ (0〜1)",
        example: "0.88",
        key: "activity.topCandidate.probability",
      },
      {
        description: "車を停めた地点の座標",
        example: "35.4437000°, 139.6380000°",
        key: "activity.parking.location.latLng",
      },
      {
        description: "車を停めた時刻",
        example: "2026-11-02T09:44:00.000+09:00",
        key: "activity.parking.startTime",
      },
      { description: "区間内で記録された経路の点の並び", key: "timelinePath" },
      {
        description: "経路の点の座標",
        example: "35.6000000°, 139.7000000°",
        key: "timelinePath.point",
      },
      {
        description: "その点を通った時刻",
        example: "2026-11-02T09:12:00.000+09:00",
        key: "timelinePath.time",
      },
      { description: "旅行などをまとめた記録", key: "timelineMemory" },
      {
        description: "旅行の目的地の Place ID",
        key: "timelineMemory.trip.destinations.identifier.placeId",
      },
      {
        description: "出発地から目的地までの距離 (km)",
        example: "412",
        key: "timelineMemory.trip.distanceFromOriginKms",
      },
      { description: "記録に付けたメモ", key: "timelineMemory.note.note" },
    ],
    source: "Android の Timeline.json の semanticSegments",
    title: "semanticSegments",
  },
  {
    id: "raw-signals",
    rows: [
      { description: "端末が記録した位置", key: "position" },
      {
        description: "位置の座標 (緯度, 経度)",
        example: "35.6000000°, 139.7000000°",
        key: "position.LatLng",
      },
      { description: "位置の誤差の目安 (m)", example: "12", key: "position.accuracyMeters" },
      { description: "標高 (m)", example: "38.2", key: "position.altitudeMeters" },
      {
        description: "位置の取得元。GPS / WIFI / CELL など",
        example: "GPS",
        key: "position.source",
      },
      {
        description: "その時点の速度 (m/s)。3.6 を掛けると km/h",
        example: "22.5",
        key: "position.speedMetersPerSecond",
      },
      {
        description: "位置を記録した時刻",
        example: "2026-11-02T09:12:30.000+09:00",
        key: "position.timestamp",
      },
      { description: "端末が推定した行動", key: "activityRecord" },
      {
        description: "行動の候補の種類。IN_VEHICLE / ON_FOOT / STILL など",
        example: "IN_VEHICLE",
        key: "activityRecord.probableActivities.type",
      },
      {
        description: "その候補の確からしさ",
        example: "0.9",
        key: "activityRecord.probableActivities.confidence",
      },
      { description: "行動を推定した時刻", key: "activityRecord.timestamp" },
      { description: "周囲の Wi-Fi の観測。出力では既定で除外", key: "wifiScan" },
      { description: "観測した時刻", key: "wifiScan.deliveryTime" },
      { description: "アクセスポイントの MAC アドレス", key: "wifiScan.devicesRecords.mac" },
      { description: "電波の強さ (dBm)", example: "-67", key: "wifiScan.devicesRecords.rawRssi" },
    ],
    source: "Android の Timeline.json の rawSignals",
    title: "rawSignals",
  },
  {
    id: "ios",
    rows: [
      { description: "区間の開始時刻と終了時刻", key: "startTime / endTime" },
      { description: "滞在先の Place ID", key: "visit.topCandidate.placeID" },
      {
        description: "滞在先の座標。geo:緯度,経度 の形",
        example: "geo:35.681200,139.767100",
        key: "visit.topCandidate.placeLocation",
      },
      { description: "場所の種類", example: "Home", key: "visit.topCandidate.semanticType" },
      {
        description: "移動の開始・終了地点。geo:緯度,経度 の形",
        key: "activity.start / activity.end",
      },
      { description: "移動距離 (m)", key: "activity.distanceMeters" },
      {
        description: "移動手段",
        example: "in passenger vehicle",
        key: "activity.topCandidate.type",
      },
      { description: "経路の点の座標", key: "timelinePath.point" },
      {
        description: "区間の開始から何分後の点か",
        example: "12",
        key: "timelinePath.durationMinutesOffsetFromStartTime",
      },
    ],
    source: "iOS の Google マップから書き出した JSON (配列)",
    title: "iOS の配列",
  },
  {
    id: "timeline-objects",
    rows: [
      { description: "滞在の情報", key: "placeVisit" },
      {
        description: "場所の座標。値は緯度・経度に 10,000,000 を掛けた整数",
        example: "356812000",
        key: "placeVisit.location.latitudeE7 / longitudeE7",
      },
      { description: "場所の名前と住所", key: "placeVisit.location.name / address" },
      { description: "Google マップの Place ID", key: "placeVisit.location.placeId" },
      {
        description: "滞在の開始・終了時刻",
        key: "placeVisit.duration.startTimestamp / endTimestamp",
      },
      { description: "移動の情報", key: "activitySegment" },
      { description: "移動の開始・終了地点", key: "activitySegment.startLocation / endLocation" },
      {
        description: "移動の開始・終了時刻",
        key: "activitySegment.duration.startTimestamp / endTimestamp",
      },
      { description: "移動距離 (m)", key: "activitySegment.distance" },
      {
        description: "移動手段",
        example: "IN_PASSENGER_VEHICLE",
        key: "activitySegment.activityType",
      },
      {
        description: "道路に合わせた経路の点 (latE7 / lngE7)",
        key: "activitySegment.waypointPath.waypoints",
      },
      {
        description: "記録された生の経路の点。時刻と誤差を含む",
        key: "activitySegment.simplifiedRawPath.points",
      },
    ],
    source: "Google Takeout の Semantic Location History",
    title: "timelineObjects",
  },
];
