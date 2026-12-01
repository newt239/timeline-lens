import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";

import { App } from "#/app";

// Jsdom では Leaflet の地図を描画できないため、地図コンポーネントは差し替える
vi.mock("#/components/timeline-map", () => ({ TimelineMap: () => null }));

test("サンプルデータを読み込むと統計とエクスポートが表示される", async () => {
  render(<App />);

  fireEvent.click(screen.getByRole("button", { name: "サンプルデータで試す" }));

  expect(await screen.findByRole("heading", { name: "日ごとの統計" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "AI に渡すデータを作る" })).toBeInTheDocument();
  const preview = screen.getByLabelText<HTMLTextAreaElement>("プレビュー");
  expect(preview.value).toContain("# 移動履歴 (2026-11-01 〜 2026-11-21)");
});
