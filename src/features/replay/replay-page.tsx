import { useEffect, useMemo, useState } from "react";

import {
  Alert,
  Button,
  Card,
  Label,
  ProgressBar,
  Slider,
  ToggleButton,
  ToggleButtonGroup,
} from "@heroui/react";
import {
  ArrowCounterClockwiseIcon,
  FilmStripIcon,
  PauseIcon,
  PlayIcon,
} from "@phosphor-icons/react";

import { ActivityIcon } from "#/components/activity-icon";
import { MapCard } from "#/components/map-card";
import { ReplayOptions, useReplayOptions } from "#/features/replay/replay-options";
import { CAN_EXPORT_VIDEO, recordReplayVideo, VIDEO_ASPECTS } from "#/features/replay/replay-video";
import { RouteReplayMap } from "#/features/replay/route-replay-map";
import { clockParts, formatDate, formatTime, toDateKey } from "#/lib/date";
import { downloadBlob } from "#/lib/download";
import { setSearchParams, useSearchParams } from "#/lib/router";
import { hideRouteZones } from "#/lib/timeline/home-zone";
import { activityLabel } from "#/lib/timeline/labels";
import { shiftRoute } from "#/lib/timeline/place-shift";
import { buildRoute, planPlayback, positionAt, progressAt } from "#/lib/timeline/route";

import type { VideoAspect, VideoProgress } from "#/features/replay/replay-video";
import type { HomeZone } from "#/lib/timeline/home-zone";
import type { PlaceShift } from "#/lib/timeline/place-shift";
import type { TimelineEntry } from "#/lib/timeline/types";

const SLIDER_STEPS = 10_000;

const SPEEDS = ["0.5", "1", "2", "4"];

const ASPECTS = Object.keys(VIDEO_ASPECTS) as VideoAspect[];

const isAspect = (value: string | null): value is VideoAspect =>
  ASPECTS.some((aspect) => aspect === value);

const FixedDigits = ({ digits }: { digits: string }) =>
  [...digits].map((digit, index) => (
    <span key={index} className="inline-grid justify-items-center">
      <span className="invisible col-start-1 row-start-1">0</span>
      <span className="col-start-1 row-start-1">{digit}</span>
    </span>
  ));

type Props = {
  entries: TimelineEntry[];
  homeZones: HomeZone[];
  placeShifts: PlaceShift[];
  isDetailed: boolean;
};

const NO_ZONES: HomeZone[] = [];
const NO_SHIFTS: PlaceShift[] = [];

export const ReplayPage = ({ entries, homeZones, placeShifts, isDetailed }: Props) => {
  const {
    follow,
    homeRadiusMeters,
    isPlaceShifted,
    isSteady,
    showsActivity,
    showsCard,
    showsTime,
    zoomOffset,
  } = useReplayOptions();
  const hiddenZones = useMemo(
    () =>
      homeRadiusMeters === undefined
        ? NO_ZONES
        : homeZones.filter(({ radiusMeters }) => radiusMeters === homeRadiusMeters),
    [homeRadiusMeters, homeZones],
  );
  const shifts = isPlaceShifted ? placeShifts : NO_SHIFTS;
  const route = useMemo(
    () => hideRouteZones(shiftRoute(buildRoute(entries), shifts), hiddenZones),
    [entries, hiddenZones, shifts],
  );
  const params = useSearchParams();
  const speedParam = params.get("speed") ?? "1";
  const speedKey = SPEEDS.includes(speedParam) ? speedParam : "1";
  const speed = Number(speedKey);
  const aspectParam = params.get("aspect");
  const aspect = isAspect(aspectParam) ? aspectParam : "16:9";
  const playback = useMemo(() => planPlayback(route, speed), [route, speed]);
  const playbackMs = playback.durationMs;
  const [progress, setProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoProgress, setVideoProgress] = useState<VideoProgress>();
  const [videoError, setVideoError] = useState<string>();

  const exportVideo = async () => {
    setIsPlaying(false);
    setVideoError(undefined);
    setVideoProgress({ phase: "tiles", ratio: 0 });
    try {
      const blob = await recordReplayVideo({
        aspect,
        hiddenZones,
        isSteady,
        isThinned: !isDetailed,
        onProgress: setVideoProgress,
        playback,
        route,
        showsActivity,
        showsCard,
        showsTime,
        zoomOffset,
      });
      const start = route.segments[0]?.times[0] ?? Date.now();
      downloadBlob(blob, `timeline-replay-${toDateKey(start)}.mp4`);
    } catch (error) {
      setVideoError(error instanceof Error ? error.message : String(error));
    } finally {
      setVideoProgress(undefined);
    }
  };

  useEffect(() => {
    if (!isPlaying) {
      return;
    }
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const delta = now - last;
      last = now;
      setProgress((current) => {
        const next = Math.min(1, current + delta / playbackMs);
        if (next >= 1) {
          setIsPlaying(false);
        }
        return next;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [isPlaying, playbackMs]);

  const position = positionAt(route, playback.pace(progress));

  if (route.segments.length === 0) {
    return (
      <Card>
        <Card.Content className="py-10 text-center font-bold">
          この期間には移動の記録がありません
        </Card.Content>
      </Card>
    );
  }

  const togglePlaying = () => {
    if (progress >= 1) {
      setProgress(0);
    }
    setIsPlaying((current) => !current);
  };

  const nextSpeed = SPEEDS[(SPEEDS.indexOf(speedKey) + 1) % SPEEDS.length] ?? "1";

  return (
    <>
      <MapCard label="地図">
        <RouteReplayMap
          route={route}
          playback={playback}
          position={position}
          progress={progress}
          follow={follow}
          isPlaying={isPlaying}
          isSteady={isSteady}
          zoomOffset={zoomOffset}
          isThinned={!isDetailed}
          hiddenZones={hiddenZones}
        />
        {position && showsCard && (
          <div className="pointer-events-none absolute top-3 left-3 z-[1000] flex flex-col gap-0.5 rounded-2xl bg-background/60 px-3 py-2 backdrop-blur-sm">
            <p className="text-lg leading-tight font-bold">
              <span className="sr-only">
                {formatDate(position.time)}
                {showsTime && ` ${formatTime(position.time)}`}
              </span>
              <span aria-hidden className="whitespace-pre tabular-nums">
                {clockParts(position.time, showsTime).map((part, index) =>
                  typeof part === "string" ? (
                    part
                  ) : (
                    <FixedDigits key={index} digits={part.digits} />
                  ),
                )}
              </span>
            </p>
            {showsActivity && (
              <p className="flex items-center gap-1.5 text-sm font-bold text-muted">
                <ActivityIcon type={position.activityType} className="size-4" />
                {activityLabel(position.activityType)}
              </p>
            )}
          </div>
        )}
        <section
          aria-label="再生"
          className="absolute right-3 bottom-[calc(var(--map-edge-radius)+0.75rem)] left-3 z-[1000] flex items-center gap-1.5 rounded-full border border-default bg-overlay/90 p-1.5 text-overlay-foreground shadow-overlay backdrop-blur-md sm:right-auto sm:bottom-3 sm:w-[32rem]"
        >
          <Button
            isIconOnly
            size="sm"
            aria-label={isPlaying ? "一時停止" : "再生"}
            onPress={togglePlaying}
          >
            {isPlaying ? (
              <PauseIcon aria-hidden weight="fill" />
            ) : (
              <PlayIcon aria-hidden weight="fill" />
            )}
          </Button>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            aria-label="最初から"
            isDisabled={progress === 0}
            onPress={() => {
              setIsPlaying(false);
              setProgress(0);
            }}
          >
            <ArrowCounterClockwiseIcon aria-hidden weight="bold" />
          </Button>
          <Slider
            aria-label="再生位置"
            className="min-w-0 flex-1 gap-0 px-1.5"
            minValue={0}
            maxValue={SLIDER_STEPS}
            value={Math.round(progress * SLIDER_STEPS)}
            onChange={(value) => {
              setProgress((Array.isArray(value) ? (value[0] ?? 0) : value) / SLIDER_STEPS);
            }}
          >
            <Slider.Track className="rounded-full border-x-[0.625rem] bg-overlay-foreground/50 dark:bg-overlay-foreground/40">
              <Slider.Fill className="shadow-[-1px_0_0_var(--accent)]" />
              <Slider.Thumb className="w-5 rounded-full after:size-4 after:rounded-full" />
            </Slider.Track>
          </Slider>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`再生速度 ×${speedKey}`}
            className="min-w-12 px-2 tabular-nums"
            onPress={() => {
              if (progress > 0 && progress < 1) {
                const next = planPlayback(route, Number(nextSpeed));
                setProgress(progressAt(next.pace, playback.pace(progress)));
              }
              setSearchParams({ speed: nextSpeed === "1" ? undefined : nextSpeed });
            }}
          >
            ×{speedKey}
          </Button>
        </section>
      </MapCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ReplayOptions canBlurHome={homeZones.length > 0} canShiftPlaces={placeShifts.length > 0} />
        <Card>
          <Card.Header>
            <Card.Title className="text-lg font-bold">動画の書き出し</Card.Title>
          </Card.Header>
          <Card.Content className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <span aria-hidden className="font-medium">
                縦横比
              </span>
              <ToggleButtonGroup
                aria-label="縦横比"
                size="sm"
                selectionMode="single"
                disallowEmptySelection
                isDisabled={videoProgress !== undefined}
                selectedKeys={new Set([aspect])}
                onSelectionChange={(keys) => {
                  const [next = "16:9"] = [...keys].map(String);
                  setSearchParams({ aspect: next === "16:9" ? undefined : next });
                }}
              >
                {ASPECTS.map((item, index) => (
                  <ToggleButton key={item} id={item} className="tabular-nums">
                    {index > 0 && <ToggleButtonGroup.Separator />}
                    {item}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </div>
            <div className="flex items-end justify-end gap-4">
              {videoProgress && (
                <ProgressBar
                  className="min-w-0 flex-1"
                  aria-label={
                    videoProgress.phase === "tiles" ? "地図を読み込み中" : "動画を書き出し中"
                  }
                  value={Math.round(videoProgress.ratio * 100)}
                >
                  <Label className="text-sm font-bold">
                    {videoProgress.phase === "tiles" ? "地図を読み込み中" : "動画を書き出し中"}
                  </Label>
                  <ProgressBar.Output />
                  <ProgressBar.Track>
                    <ProgressBar.Fill />
                  </ProgressBar.Track>
                </ProgressBar>
              )}
              <Button
                variant="primary"
                isDisabled={!CAN_EXPORT_VIDEO || videoProgress !== undefined}
                onPress={() => {
                  void exportVideo();
                }}
              >
                <FilmStripIcon aria-hidden weight="bold" />
                動画を書き出す
              </Button>
            </div>
            {videoError && (
              <Alert status="danger">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{videoError}</Alert.Title>
                </Alert.Content>
              </Alert>
            )}
          </Card.Content>
        </Card>
      </div>
    </>
  );
};
