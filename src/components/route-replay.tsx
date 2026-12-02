import { useEffect, useMemo, useState } from "react";

import { Button, Card, Slider, Switch, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { ArrowCounterClockwiseIcon, PauseIcon, PlayIcon } from "@phosphor-icons/react";

import { ActivityIcon } from "#/components/activity-icon";
import { RouteReplayMap } from "#/components/route-replay-map";
import { formatDate, formatDistance, formatTime } from "#/lib/date";
import { activityLabel } from "#/lib/timeline/labels";
import { buildRoute, positionAt } from "#/lib/timeline/route";

import type { TimelineEntry } from "#/lib/timeline/types";

type Props = {
  entries: TimelineEntry[];
};

const BASE_DURATION_MS = 30_000;

const SPEEDS = [0.5, 1, 2, 4] as const;

type Speed = (typeof SPEEDS)[number];

const SLIDER_STEPS = 1000;

const isSpeed = (value: unknown): value is Speed => SPEEDS.some((speed) => speed === value);

export const RouteReplay = ({ entries }: Props) => {
  const route = useMemo(() => buildRoute(entries), [entries]);
  const [progress, setProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const [follow, setFollow] = useState(true);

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

  const distance = progress * route.totalDistance;
  const position = positionAt(route, distance);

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
    <Card className="overflow-hidden p-0">
      <RouteReplayMap route={route} distance={distance} follow={follow} />
      <Card.Content className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {position && (
            <>
              <p className="text-xl font-bold tabular-nums">
                {formatDate(position.time)} {formatTime(position.time)}
              </p>
              <p className="flex items-center gap-1.5 font-bold">
                <ActivityIcon type={position.activityType} className="size-5" />
                {activityLabel(position.activityType)}
              </p>
            </>
          )}
          <p className="font-bold tabular-nums">
            {formatDistance(distance)} / {formatDistance(route.totalDistance)}
          </p>
        </div>
        <Slider
          aria-label="再生位置"
          minValue={0}
          maxValue={SLIDER_STEPS}
          value={Math.round(progress * SLIDER_STEPS)}
          onChange={(value) => {
            setProgress((Array.isArray(value) ? (value[0] ?? 0) : value) / SLIDER_STEPS);
          }}
        >
          <Slider.Track>
            <Slider.Fill />
            <Slider.Thumb />
          </Slider.Track>
        </Slider>
        <div className="flex flex-wrap items-center gap-3">
          <Button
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
              const value = Number([...keys][0]);
              if (isSpeed(value)) {
                setSpeed(value);
              }
            }}
          >
            {SPEEDS.map((item, index) => (
              <ToggleButton key={item} id={String(item)} className="tabular-nums">
                {index > 0 && <ToggleButtonGroup.Separator />}×{item}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Switch isSelected={follow} onChange={setFollow}>
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <span className="font-medium">地図を追従</span>
            </Switch.Content>
          </Switch>
        </div>
      </Card.Content>
    </Card>
  );
};
