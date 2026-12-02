import "fake-indexeddb/auto";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";

import { App } from "#/app";
import { parseTimeline } from "#/lib/timeline/parse";
import { createSampleTimeline } from "#/lib/timeline/sample";
import { loadStoredEntries, saveEntries } from "#/lib/timeline/storage";

vi.mock("#/components/timeline-map", () => ({ TimelineMap: () => null }));

test("保存したデータをリロード後に復元し、消去ボタンで消せる", async () => {
  await saveEntries(parseTimeline(createSampleTimeline()).entries);

  render(<App />);

  expect(await screen.findByRole("link", { name: "概要" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "データを消去" }));

  expect(await screen.findByRole("button", { name: "サンプルで試す" })).toBeInTheDocument();
  await waitFor(async () => {
    expect(await loadStoredEntries()).toBeUndefined();
  });
});
