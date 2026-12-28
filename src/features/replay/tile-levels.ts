const clampLevel = (level: number) => Math.max(0, Math.min(19, level));

export const planTileLevels = (zooms: number[], settledBias: number, transitionBias: number) => {
  const isSettled = zooms.map(
    (zoom, index) => zoom === zooms[index - 1] || zoom === zooms[index + 1],
  );
  const offsetOf = (index: number) =>
    (zooms[index] ?? 0) - clampLevel(Math.round(zooms[index] ?? 0) - settledBias);
  const levels: number[] = [];
  let before = -1;
  let after = -1;
  for (const [index, zoom] of zooms.entries()) {
    if (isSettled[index]) {
      before = index;
      levels.push(zoom - offsetOf(index));
      continue;
    }
    if (after < index) {
      after = isSettled.indexOf(true, index);
    }
    const from = before === -1 ? after : before;
    const to = after === -1 ? before : after;
    if (from === -1 || to === -1) {
      levels.push(clampLevel(Math.round(zoom) - settledBias));
      continue;
    }
    const ratio = to > from ? (index - from) / (to - from) : 0;
    const offset = offsetOf(from) + (offsetOf(to) - offsetOf(from)) * ratio;
    levels.push(clampLevel(zoom - offset - transitionBias * Math.sin(Math.PI * ratio)));
  }
  return levels;
};
