import { expect, test } from "vite-plus/test";

import { EMPTY_FILE_MESSAGE, UNSUPPORTED_FORMAT_MESSAGE } from "#/lib/timeline/parse";
import { readTimelineFiles } from "#/lib/timeline/read-files";
import { createSampleTimeline } from "#/lib/timeline/sample";

const noop = () => {};

test("ファイルを読み込んで記録を返す", async () => {
  const file = new File([JSON.stringify(createSampleTimeline())], "Timeline.json", { type: "" });

  const { entries, formats } = await readTimelineFiles([file], noop);

  expect(entries.length).toBeGreaterThan(0);
  expect(formats).toEqual(["ondevice-android"]);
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
