import { expect, test } from "vite-plus/test";

import { READ_FAILED_MESSAGE, streamFileText } from "#/lib/timeline/read-file";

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
