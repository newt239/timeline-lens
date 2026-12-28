import { useMemo, useState } from "react";

import { canvas } from "leaflet";
import {
  CircleMarker,
  MapContainer,
  Pane,
  Polyline,
  Popup,
  useMap,
  useMapEvents,
} from "react-leaflet";

import { BaseTileLayer } from "#/components/base-tile-layer";
import { FitMapSize } from "#/components/fit-map-size";
import { MapPanButtons } from "#/components/map-pan-buttons";
import { MapZoomButtons } from "#/components/map-zoom-buttons";
import { TwoFingerPan } from "#/components/two-finger-pan";
import { DetailedLayers } from "#/features/overview/detailed-layers";
import { GapLines } from "#/features/overview/gap-lines";
import { ActivityDetail, VisitDetail } from "#/features/overview/map-details";
import { toWorld } from "#/lib/geo";
import {
  cellSizeAt,
  clusterPoints,
  containsBounds,
  lineCellSize,
  nearestEdge,
  prepareLines,
  thinLines,
  worldBoundsOf,
} from "#/lib/thin";
import { activityColor } from "#/lib/timeline/labels";
import { activityTrack, alongGreatCircles, buildTrack } from "#/lib/timeline/route";

import type { ActivityLine } from "#/features/overview/map-details";
import type { LatLng } from "#/lib/geo";
import type { GridView, PointCluster, ThinEdge } from "#/lib/thin";
import type { SemanticType, TimelineEntry, TrackPath, Visit } from "#/lib/timeline/types";

import type { LatLngTuple, Map as LeafletMap, PathOptions } from "leaflet";

type Props = {
  entries: TimelineEntry[];
  isDetailed: boolean;
  showVisits: boolean;
  showActivities: boolean;
  showPaths: boolean;
};

type Selection =
  | { kind: "visit"; position: LatLng; cluster: PointCluster<Visit> }
  | { kind: "activity"; position: LatLng; edge: ThinEdge<ActivityLine> };

const toTuple = (point: LatLng): LatLngTuple => [point.lat, point.lng];

const VISIT_COLORS: Record<SemanticType, string> = {
  HOME: "#e8590c",
  OTHER: "#1971c2",
  WORK: "#7048e8",
};

const VISIT_CELL_PX = 18;
const VIEW_PADDING = 0.5;
const HIT_PX = 8;
const COARSE_HIT_PX = 16;
const TILE_SIZE = 256;

const PATH_OPTIONS = { color: "#343a40", interactive: false, opacity: 0.55, weight: 2.5 };
const CASING_OPTIONS = { color: "#ffffff", interactive: false, opacity: 0.9, weight: 8 };

const PATHS_PANE = { zIndex: 400 };
const ACTIVITIES_PANE = { zIndex: 410 };
const VISITS_PANE = { zIndex: 420 };

const VISIT_OPTIONS = Object.fromEntries(
  Object.entries(VISIT_COLORS).map(([type, fillColor]) => [
    type,
    { color: "#ffffff", fillColor, fillOpacity: 0.95, interactive: false, opacity: 1, weight: 2.5 },
  ]),
) as Record<SemanticType, PathOptions>;

const activityOptionsCache = new Map<string, PathOptions>();

const activityOptions = (group: string) => {
  const cached = activityOptionsCache.get(group);
  if (cached) {
    return cached;
  }
  const [type = "", straight] = group.split("|");
  const options: PathOptions = {
    color: activityColor(type),
    dashArray: straight === "1" ? "8 8" : undefined,
    interactive: false,
    lineCap: "round",
    lineJoin: "round",
    opacity: 1,
    weight: 4.5,
  };
  activityOptionsCache.set(group, options);
  return options;
};

const stayRadius = (stayMs: number) => Math.min(13, 6 + Math.sqrt(stayMs / 3_600_000) * 2);

type MapView = { zoom: number; lines: GridView; visits: GridView };

const hitPx = () => (window.matchMedia("(pointer: coarse)").matches ? COARSE_HIT_PX : HIT_PX);

const viewBoundsOf = (map: LeafletMap, padding: number) => {
  const bounds = map.getBounds();
  return worldBoundsOf(
    [bounds.getNorthWest(), bounds.getSouthEast()].map(({ lat, lng }) => ({ lat, lng })),
    padding,
  );
};

const viewOf = (map: LeafletMap): MapView => {
  const zoom = map.getZoom();
  const { lat } = map.getCenter();
  const bounds = viewBoundsOf(map, VIEW_PADDING);
  return {
    lines: { bounds, cellSize: lineCellSize(zoom, lat) },
    visits: { bounds, cellSize: cellSizeAt(zoom, lat, VISIT_CELL_PX) },
    zoom,
  };
};

const groupEdges = <T,>(edges: ThinEdge<T>[]) => {
  const groups = new Map<string, LatLngTuple[][]>();
  for (const edge of edges) {
    const lines = groups.get(edge.group) ?? [];
    lines.push([toTuple(edge.from), toTuple(edge.to)]);
    groups.set(edge.group, lines);
  }
  return [...groups.entries()].map(([group, positions]) => ({ group, positions }));
};

const activityGroup = (type: string, isStraight: boolean) => `${type}|${isStraight ? "1" : "0"}`;

const ThinnedLayers = ({ entries, showVisits, showActivities, showPaths }: Props) => {
  const map = useMap();
  const [view, setView] = useState(() => viewOf(map));
  const [selection, setSelection] = useState<Selection>();

  const track = useMemo(() => buildTrack(entries), [entries]);
  const activityLines = useMemo(
    () =>
      prepareLines(
        entries.flatMap((entry): ActivityLine[] => {
          if (entry.kind !== "activity") {
            return [];
          }
          const recorded = activityTrack(entry, track);
          return [
            {
              activity: entry,
              isStraight: recorded.points.length <= 2,
              points: alongGreatCircles(recorded).points,
            },
          ];
        }),
        ({ points }) => points,
        ({ activity, isStraight }) => activityGroup(activity.activityType, isStraight),
      ),
    [entries, track],
  );
  const pathLines = useMemo(
    () =>
      prepareLines(
        entries.filter((entry): entry is TrackPath => entry.kind === "path"),
        (path) => path.points,
        () => "path",
      ),
    [entries],
  );
  const visits = useMemo(
    () => entries.filter((entry): entry is Visit => entry.kind === "visit"),
    [entries],
  );

  const activityEdges = useMemo(
    () => (showActivities ? thinLines(activityLines, view.lines) : []),
    [activityLines, view, showActivities],
  );
  const pathEdges = useMemo(
    () => (showPaths ? thinLines(pathLines, view.lines) : []),
    [pathLines, view, showPaths],
  );
  const visitClusters = useMemo(
    () =>
      showVisits
        ? clusterPoints(
            visits,
            (visit) => visit.location,
            (visit) => visit.end - visit.start,
            view.visits,
          )
        : [],
    [visits, view, showVisits],
  );
  const activityGroups = useMemo(() => groupEdges(activityEdges), [activityEdges]);
  const pathPositions = useMemo(
    () => pathEdges.map((edge) => [toTuple(edge.from), toTuple(edge.to)]),
    [pathEdges],
  );
  const casingPositions = useMemo(
    () => activityGroups.flatMap(({ positions }) => positions),
    [activityGroups],
  );

  useMapEvents({
    click: (event) => {
      const { x, y } = toWorld(event.latlng);
      const scale = TILE_SIZE * 2 ** view.zoom;
      const visit = visitClusters.find(
        (cluster) =>
          Math.hypot(cluster.x - x, cluster.y - y) * scale <=
          stayRadius(cluster.weight) + hitPx() / 2,
      );
      if (visit) {
        setSelection({ cluster: visit, kind: "visit", position: visit.point });
        return;
      }
      const edge = nearestEdge(activityEdges, x, y, hitPx() / scale);
      setSelection(
        edge && {
          edge,
          kind: "activity",
          position: { lat: event.latlng.lat, lng: event.latlng.lng },
        },
      );
    },
    moveend: () => {
      if (map.getZoom() !== view.zoom || !containsBounds(view.lines.bounds, viewBoundsOf(map, 0))) {
        setView(viewOf(map));
      }
    },
  });

  return (
    <>
      <Pane name="overview-paths" style={PATHS_PANE}>
        <Polyline positions={pathPositions} pathOptions={PATH_OPTIONS} />
      </Pane>
      <Pane name="overview-activities" style={ACTIVITIES_PANE}>
        <Polyline positions={casingPositions} pathOptions={CASING_OPTIONS} />
        {activityGroups.map(({ group, positions }) => (
          <Polyline key={group} positions={positions} pathOptions={activityOptions(group)} />
        ))}
      </Pane>
      <Pane name="overview-visits" style={VISITS_PANE}>
        {visitClusters.map((cluster) => (
          <CircleMarker
            key={`${cluster.x}:${cluster.y}`}
            center={toTuple(cluster.point)}
            radius={stayRadius(cluster.weight)}
            pathOptions={VISIT_OPTIONS[cluster.item.semanticType]}
          />
        ))}
      </Pane>
      {selection && (
        <Popup
          position={toTuple(selection.position)}
          eventHandlers={{
            remove: () => {
              setSelection(undefined);
            },
          }}
        >
          {selection.kind === "visit" ? (
            <VisitDetail cluster={selection.cluster} />
          ) : (
            <ActivityDetail edge={selection.edge} />
          )}
        </Popup>
      )}
    </>
  );
};

export const TimelineMap = (props: Props) => {
  const { entries, isDetailed, showActivities } = props;
  const renderer = useMemo(() => canvas({ tolerance: hitPx() }), []);

  const bounds = useMemo(() => {
    let minLat = 90;
    let maxLat = -90;
    let minLng = 180;
    let maxLng = -180;
    const include = (point: LatLng) => {
      minLat = Math.min(minLat, point.lat);
      maxLat = Math.max(maxLat, point.lat);
      minLng = Math.min(minLng, point.lng);
      maxLng = Math.max(maxLng, point.lng);
    };
    for (const entry of entries) {
      if (entry.kind === "visit") {
        include(entry.location);
      } else if (entry.kind === "activity") {
        include(entry.from);
        include(entry.to);
      } else {
        for (const point of entry.points) {
          include(point);
        }
      }
    }
    return minLat > maxLat
      ? undefined
      : ([
          [minLat, minLng],
          [maxLat, maxLng],
        ] satisfies LatLngTuple[]);
  }, [entries]);

  return (
    <MapContainer
      key={bounds?.join("/")}
      className="size-full"
      {...(bounds
        ? { bounds, boundsOptions: { maxZoom: 15, padding: [24, 24] } }
        : { center: [35.681, 139.767], zoom: 11 })}
      preferCanvas
      renderer={renderer}
      zoomControl={false}
    >
      <BaseTileLayer />
      <FitMapSize />
      <TwoFingerPan />
      <MapPanButtons placement="bottom-left" />
      <MapZoomButtons />
      {showActivities && <GapLines entries={entries} />}
      {isDetailed ? (
        <DetailedLayers {...props} visitColors={VISIT_COLORS} />
      ) : (
        <ThinnedLayers {...props} />
      )}
    </MapContainer>
  );
};
