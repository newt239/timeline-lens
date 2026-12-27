import { ActivityIcon } from "#/components/activity-icon";
import { TimeRange } from "#/features/overview/time-range";
import { formatDistance, formatDuration } from "#/lib/date";
import { activityLabel, SEMANTIC_LABELS } from "#/lib/timeline/labels";

import type { LatLng } from "#/lib/geo";
import type { PointCluster, ThinEdge } from "#/lib/thin";
import type { Activity, Visit } from "#/lib/timeline/types";

export type ActivityLine = { activity: Activity; isStraight: boolean; points: LatLng[] };

export const VisitDetail = ({
  cluster: { item, count, weight },
}: {
  cluster: PointCluster<Visit>;
}) => (
  <div className="flex flex-col gap-1.5">
    <p className="text-base font-bold">
      {item.name ?? SEMANTIC_LABELS[item.semanticType] ?? "滞在"}
    </p>
    {item.address && <p>{item.address}</p>}
    <TimeRange start={item.start} end={item.end} />
    {count > 1 && (
      <p className="tabular-nums">
        この付近に{count}回の滞在
        <span className="ml-2 font-bold">{formatDuration(weight)}</span>
      </p>
    )}
  </div>
);

export const ActivityDetail = ({
  edge: {
    item: { activity: item },
    count,
  },
}: {
  edge: ThinEdge<ActivityLine>;
}) => (
  <div className="flex flex-col gap-1.5">
    <p className="flex items-center gap-2 text-base font-bold">
      <ActivityIcon type={item.activityType} className="size-5" />
      {activityLabel(item.activityType)}
      <span className="ml-auto tabular-nums">{formatDistance(item.distanceMeters)}</span>
    </p>
    <TimeRange start={item.start} end={item.end} />
    {count > 1 && <p className="tabular-nums">この区間を通った移動 {count}件</p>}
  </div>
);
