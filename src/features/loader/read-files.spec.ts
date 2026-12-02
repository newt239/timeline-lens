import { expect, test } from "vite-plus/test";

import {
  EMPTY_FILE_MESSAGE,
  READ_FAILED_MESSAGE,
  readTimelineFiles,
  streamFileText,
  UNSUPPORTED_FORMAT_MESSAGE,
} from "#/features/loader/read-files";
import { createSampleTimeline } from "#/lib/timeline/sample";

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

const textBlob = (content: string) => {
  const bytes = new TextEncoder().encode(content);
  return {
    size: bytes.length,
    slice: (start?: number, end?: number) => {
      const part = bytes.slice(start, end);
      return { arrayBuffer: async () => part.buffer } as Blob;
    },
  };
};

test("チャンクごとに文字列と読み込んだバイト数を通知する", async () => {
  const content = JSON.stringify({
    name: "東京駅",
    values: Array.from({ length: 2_000_000 }, (_, i) => i),
  });
  const file = textBlob(content);
  const texts: string[] = [];
  const progress: number[] = [];

  await streamFileText(file, (text, loaded) => {
    texts.push(text);
    progress.push(loaded);
  });

  expect(texts.length).toBeGreaterThan(1);
  expect(texts.join("")).toBe(content);
  expect(progress.at(-1)).toBe(file.size);
});

test("読み込みに失敗したら案内つきのエラーにする", async () => {
  const file = {
    size: 10,
    slice: () =>
      ({
        arrayBuffer: async () => {
          throw new DOMException("denied", "NotReadableError");
        },
      }) as unknown as Blob,
  };

  await expect(streamFileText(file, () => {})).rejects.toThrow(READ_FAILED_MESSAGE);
});
