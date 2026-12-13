import { useEffect, useMemo, useState } from "react";

import {
  Alert,
  Button,
  Card,
  Label,
  ProgressBar,
  Slider,
  Switch,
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
import { CAN_EXPORT_VIDEO, recordReplayVideo, VIDEO_ASPECTS } from "#/features/replay/replay-video";
import { RouteReplayMap } from "#/features/replay/route-replay-map";
import { formatDate, formatDistance, formatTime, toDateKey } from "#/lib/date";
import { downloadBlob } from "#/lib/download";
import { setSearchParams, useSearchParams } from "#/lib/router";
import { activityLabel } from "#/lib/timeline/labels";
import { buildRoute, planPace, positionAt } from "#/lib/timeline/route";

import type { VideoAspect, VideoProgress } from "#/features/replay/replay-video";
import type { TimelineEntry } from "#/lib/timeline/types";

const BASE_DURATION_MS = 60_000;

const SPEEDS = ["0.5", "1", "2", "4"];

const ASPECTS = Object.keys(VIDEO_ASPECTS) as VideoAspect[];

const isAspect = (value: string | null): value is VideoAspect =>
  ASPECTS.some((aspect) => aspect === value);

export const ReplayPage = ({ entries }: { entries: TimelineEntry[] }) => {
  const route = useMemo(() => buildRoute(entries), [entries]);
  const pace = useMemo(() => planPace(route), [route]);
  const params = useSearchParams();
  const speedParam = params.get("speed") ?? "1";
  const speed = SPEEDS.includes(speedParam) ? Number(speedParam) : 1;
  const follow = params.get("follow") !== "off";
  const aspectParam = params.get("aspect");
  const aspect = isAspect(aspectParam) ? aspectParam : "16:9";
  const playbackMs = BASE_DURATION_MS / speed;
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
        onProgress: setVideoProgress,
        playbackMs,
        route,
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
        const next = Math.min(1, current + (delta * speed) / BASE_DURATION_MS);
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
  }, [isPlaying, speed]);

  const clock = pace(progress);
  const position = positionAt(route, clock);

  if (route.segments.length === 0) {
    return (
      <Card>
        <Card.Content className="py-10 text-center font-bold">
          この期間には移動の記録がありません
        </Card.Content>
      </Card>
    );
  }

  return (
    <MapCard label="地図">
      <RouteReplayMap
        route={route}
        pace={pace}
        position={position}
        clock={clock}
        playbackMs={playbackMs}
        follow={follow}
      />
      <section
        aria-label="再生"
        className="absolute right-3 bottom-8 left-3 z-[1000] flex max-h-[calc(100%-5rem)] flex-col gap-3 overflow-y-auto rounded-3xl border border-default bg-overlay/90 p-4 shadow-overlay backdrop-blur-md sm:right-auto sm:bottom-3 sm:w-[28rem]"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {position && (
            <>
              <p className="text-lg font-bold tabular-nums">
                {formatDate(position.time)} {formatTime(position.time)}
              </p>
              <p className="flex items-center gap-1.5 text-sm font-bold">
                <ActivityIcon type={position.activityType} className="size-5" />
                {activityLabel(position.activityType)}
              </p>
            </>
          )}
          <p className="text-sm font-bold tabular-nums">
            {formatDistance(position?.distance ?? 0)} / {formatDistance(route.totalDistance)}
          </p>
        </div>
        <Slider
          aria-label="再生位置"
          minValue={0}
          maxValue={1000}
          value={Math.round(progress * 1000)}
          onChange={(value) => {
            setProgress((Array.isArray(value) ? (value[0] ?? 0) : value) / 1000);
          }}
        >
          <Slider.Track>
            <Slider.Fill />
            <Slider.Thumb />
          </Slider.Track>
        </Slider>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onPress={() => {
              if (progress >= 1) {
                setProgress(0);
              }
              setIsPlaying((current) => !current);
            }}
          >
            {isPlaying ? (
              <PauseIcon aria-hidden weight="fill" />
            ) : (
              <PlayIcon aria-hidden weight="fill" />
            )}
            {isPlaying ? "一時停止" : "再生"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            isDisabled={progress === 0}
            onPress={() => {
              setIsPlaying(false);
              setProgress(0);
            }}
          >
            <ArrowCounterClockwiseIcon aria-hidden weight="bold" />
            最初から
          </Button>
          <ToggleButtonGroup
            aria-label="再生速度"
            size="sm"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={new Set([String(speed)])}
            onSelectionChange={(keys) => {
              setSearchParams({ speed: String([...keys][0] ?? "1") });
            }}
          >
            {SPEEDS.map((item, index) => (
              <ToggleButton key={item} id={item} className="tabular-nums">
                {index > 0 && <ToggleButtonGroup.Separator />}×{item}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Switch
            size="sm"
            isSelected={follow}
            onChange={(isSelected) => {
              setSearchParams({ follow: isSelected ? undefined : "off" });
            }}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <span className="text-sm font-medium">自動カメラ</span>
            </Switch.Content>
          </Switch>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-default pt-3">
          <ToggleButtonGroup
            aria-label="動画の縦横比"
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
          <Button
            size="sm"
            variant="secondary"
            className="ml-auto"
            isDisabled={!CAN_EXPORT_VIDEO || videoProgress !== undefined}
            onPress={() => {
              void exportVideo();
            }}
          >
            <FilmStripIcon aria-hidden weight="bold" />
            動画を書き出す
          </Button>
        </div>
        {videoProgress && (
          <ProgressBar
            aria-label={videoProgress.phase === "tiles" ? "地図を読み込み中" : "動画を書き出し中"}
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
        {videoError && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{videoError}</Alert.Title>
            </Alert.Content>
          </Alert>
        )}
      </section>
    </MapCard>
  );
};
