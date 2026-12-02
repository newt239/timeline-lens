import { expect, test } from "vite-plus/test";

import { streamFileText } from "#/lib/timeline/read-file";

test("チャンクごとに文字列と読み込んだバイト数を通知する", async () => {
  const content = JSON.stringify({
    name: "東京駅",
    values: Array.from({ length: 5000 }, (_, i) => i),
  });
  const bytes = new TextEncoder().encode(content);
  const file = {
    size: bytes.length,
    stream: () => new Response(bytes).body as ReturnType<Blob["stream"]>,
  };
  const texts: string[] = [];
  const progress: number[] = [];

  await streamFileText(file, (text, loaded) => {
    texts.push(text);
    progress.push(loaded);
  });

  expect(texts.join("")).toBe(content);
  expect(progress.at(-1)).toBe(file.size);
});
