import { expect, test } from "vite-plus/test";

import {
  EMPTY_FILE_MESSAGE,
  READ_FAILED_MESSAGE,
  readTimelineFiles,
  UNSUPPORTED_FORMAT_MESSAGE,
} from "#/features/loader/read-files";
import { createSampleTimeline } from "#/features/loader/sample";

const noop = () => {};

test("ファイルを読み込んで記録を返す", async () => {
  const file = new File([JSON.stringify(createSampleTimeline())], "Timeline.json", { type: "" });

  const { entries, records } = await readTimelineFiles([file, file], noop);

  expect(entries.length).toBeGreaterThan(0);
  expect(new Set(entries.map((entry) => `${entry.kind}:${entry.start}:${entry.end}`)).size).toBe(
    entries.length,
  );
  expect(entries.map((entry) => entry.start)).toEqual(
    entries.map((entry) => entry.start).toSorted((x, y) => x - y),
  );
  expect(records.length).toBeGreaterThan(0);
});

test("空のファイルはファイル名つきでエラーにする", async () => {
  const file = new File([], "タイムライン.json");

  await expect(readTimelineFiles([file], noop)).rejects.toThrow(
    `タイムライン.json: ${EMPTY_FILE_MESSAGE}`,
  );
});

test("対応していない形式はエラーにする", async () => {
  const file = new File(['{"foo":1}'], "other.json");

  await expect(readTimelineFiles([file], noop)).rejects.toThrow(UNSUPPORTED_FORMAT_MESSAGE);
});

test("途中で切れたファイルは壊れていると伝える", async () => {
  const file = new File(['{"semanticSegments":[{"startTime":'], "broken.json");

  await expect(readTimelineFiles([file], noop)).rejects.toThrow("broken.json: JSON として");
});

test("4MB を超えるファイルも区切って読み、マルチバイト文字が切れ目にかかっても壊れない", async () => {
  const sample = createSampleTimeline(3);
  const content = JSON.stringify({ padding: "東京駅".repeat(1_500_000), ...sample });
  const file = new File([content], "large.json");
  const progress: number[] = [];

  const { entries } = await readTimelineFiles([file], ({ loadedBytes }) => {
    progress.push(loadedBytes);
  });

  const small = await readTimelineFiles([new File([JSON.stringify(sample)], "small.json")], noop);
  expect(file.size).toBeGreaterThan(4 * 1024 * 1024);
  expect(entries).toEqual(small.entries);
  expect(progress.at(-1)).toBe(file.size);
});

test("読み込みに失敗したら案内つきのエラーにする", async () => {
  const file = {
    name: "cloud.json",
    size: 10,
    slice: () =>
      ({
        arrayBuffer: async () => {
          throw new DOMException("denied", "NotReadableError");
        },
      }) as unknown as Blob,
  } as unknown as File;

  await expect(readTimelineFiles([file], noop)).rejects.toThrow(
    `cloud.json: ${READ_FAILED_MESSAGE}`,
  );
});
