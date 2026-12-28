import { createElement } from "react";
import type { ReactElement } from "react";
import { flushSync } from "react-dom";

import { createRoot } from "react-dom/client";

import { ActivityIcon } from "#/components/activity-icon";
import { clockParts } from "#/lib/date";
import { activityLabel } from "#/lib/timeline/labels";

import type { RoutePosition } from "#/lib/timeline/route";

type Theme = {
  background: string;
  fontFamily: string;
  foreground: string;
  muted: string;
  radius: number;
};

const SCALE = 1.4;
const OFFSET = 12;
const PADDING_X = 12;
const PADDING_Y = 8;
const LINE_GAP = 2;
const BACKGROUND_OPACITY = 0.6;
const BACKDROP_BLUR = 8;
const TITLE = { lineHeight: 22.5, size: 18 };
const DETAIL = { lineHeight: 20, size: 14 };
const ICON_SIZE = 16;
const ICON_GAP = 6;
const ICON_VIEW_BOX = 256;

const mountHidden = (className: string) => {
  const element = document.createElement("div");
  element.className = className;
  element.hidden = true;
  document.body.append(element);
  return element;
};

const readTheme = (): Theme => {
  const card = mountHidden("rounded-2xl bg-background text-foreground");
  const detail = mountHidden("text-muted");
  const { backgroundColor, borderTopLeftRadius, color, fontFamily } = getComputedStyle(card);
  const theme = {
    background: backgroundColor,
    fontFamily,
    foreground: color,
    muted: getComputedStyle(detail).color,
    radius: Number.parseFloat(borderTopLeftRadius),
  };
  card.remove();
  detail.remove();
  return theme;
};

export const readIconPath = (icon: ReactElement) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  flushSync(() => {
    root.render(icon);
  });
  const outline = new Path2D();
  for (const path of container.querySelectorAll("path")) {
    outline.addPath(new Path2D(path.getAttribute("d") ?? ""));
  }
  root.unmount();
  return outline;
};

const baselineOf = (context: CanvasRenderingContext2D, top: number, lineHeight: number) => {
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } =
    context.measureText("0");
  return top + (lineHeight + ascent - descent) / 2;
};

const DIGITS = [..."0123456789"];

const widest = (context: CanvasRenderingContext2D, texts: string[]) =>
  Math.max(...texts.map((text) => context.measureText(text).width));

export const createReplayCard = (activityTypes: string[], showsTime: boolean) => {
  const { background, fontFamily, foreground, muted, radius } = readTheme();
  const icons = new Map(
    [...new Set(activityTypes)].map((type) => [
      type,
      readIconPath(createElement(ActivityIcon, { type })),
    ]),
  );
  const titleFont = `bold ${TITLE.size}px ${fontFamily}`;
  const detailFont = `bold ${DETAIL.size}px ${fontFamily}`;
  const labels = [...icons.keys()].map(activityLabel);
  const showsActivity = labels.length > 0;
  let metrics: { detailWidth: number; digitWidth: number } | undefined;

  return (context: CanvasRenderingContext2D, { activityType, time }: RoutePosition) => {
    const label = activityLabel(activityType);
    context.save();
    context.scale(SCALE, SCALE);
    context.translate(OFFSET, OFFSET);
    context.textBaseline = "alphabetic";

    if (!metrics) {
      context.font = detailFont;
      const detailWidth = showsActivity ? ICON_SIZE + ICON_GAP + widest(context, labels) : 0;
      context.font = titleFont;
      metrics = { detailWidth, digitWidth: widest(context, DIGITS) };
    }
    const { detailWidth, digitWidth } = metrics;
    context.font = titleFont;
    const title = clockParts(time, showsTime).map((part) =>
      typeof part === "string"
        ? { text: part, width: context.measureText(part).width }
        : { digits: [...part.digits], width: part.digits.length * digitWidth },
    );
    const titleWidth = title.reduce((sum, part) => sum + part.width, 0);
    const width = Math.max(titleWidth, detailWidth) + PADDING_X * 2;
    const height =
      PADDING_Y * 2 + TITLE.lineHeight + (showsActivity ? LINE_GAP + DETAIL.lineHeight : 0);

    context.save();
    context.beginPath();
    context.roundRect(0, 0, width, height, radius);
    context.clip();
    context.filter = `blur(${BACKDROP_BLUR * SCALE}px)`;
    const bleed = BACKDROP_BLUR * 3;
    const source = [-bleed, -bleed, width + bleed * 2, height + bleed * 2] as const;
    context.drawImage(
      context.canvas,
      (OFFSET + source[0]) * SCALE,
      (OFFSET + source[1]) * SCALE,
      source[2] * SCALE,
      source[3] * SCALE,
      ...source,
    );
    context.filter = "none";
    context.globalAlpha = BACKGROUND_OPACITY;
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    context.restore();

    context.fillStyle = foreground;
    const titleBaseline = baselineOf(context, PADDING_Y, TITLE.lineHeight);
    let titleX = PADDING_X;
    for (const part of title) {
      if (part.digits) {
        context.textAlign = "center";
        for (const [index, digit] of part.digits.entries()) {
          context.fillText(digit, titleX + (index + 0.5) * digitWidth, titleBaseline);
        }
        context.textAlign = "start";
      } else {
        context.fillText(part.text, titleX, titleBaseline);
      }
      titleX += part.width;
    }
    if (!showsActivity) {
      context.restore();
      return;
    }

    const detailTop = PADDING_Y + TITLE.lineHeight + LINE_GAP;
    context.font = detailFont;
    context.fillStyle = muted;
    context.fillText(
      label,
      PADDING_X + ICON_SIZE + ICON_GAP,
      baselineOf(context, detailTop, DETAIL.lineHeight),
    );
    const icon = icons.get(activityType);
    if (icon) {
      context.translate(PADDING_X, detailTop + (DETAIL.lineHeight - ICON_SIZE) / 2);
      context.scale(ICON_SIZE / ICON_VIEW_BOX, ICON_SIZE / ICON_VIEW_BOX);
      context.fill(icon);
    }
    context.restore();
  };
};
