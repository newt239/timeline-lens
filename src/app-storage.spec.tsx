import "fake-indexeddb/auto";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";

import { App } from "#/app";
import { createSampleTimeline } from "#/features/loader/sample";
import { prepareDataset } from "#/lib/timeline/dataset";
import { createTimelineExtractor } from "#/lib/timeline/parse";
import { loadStoredSource, migrateStoredDataset, saveDataset } from "#/lib/timeline/storage";

vi.mock("#/features/overview/timeline-map", () => ({ TimelineMap: () => null }));

test("保存したデータをリロード後に復元し、消去ボタンで消せる", async () => {
  const extractor = createTimelineExtractor();
  extractor.write(JSON.stringify(createSampleTimeline()));
  await saveDataset(prepareDataset(extractor.end()));

  await act(async () => {
    render(<App />);
  });

  expect(await screen.findByRole("link", { name: "概要" })).toBeInTheDocument();
  expect(await screen.findByText("移動距離")).toBeInTheDocument();

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "データを消去" }));
  });

  expect(await screen.findByRole("button", { name: "サンプルで試す" })).toBeInTheDocument();
  await waitFor(async () => {
    expect(await loadStoredSource(migrateStoredDataset)).toBeUndefined();
  });
});
