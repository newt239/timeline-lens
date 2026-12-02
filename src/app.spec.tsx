import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";

import { App } from "#/app";

vi.mock("#/components/timeline-map", () => ({ TimelineMap: () => null }));

test("サンプルデータを読み込み、ナビでページを切り替えられる", async () => {
  render(<App />);

  fireEvent.click(await screen.findByRole("button", { name: "サンプルで試す" }));

  expect(await screen.findByText("移動距離")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("link", { name: "推移" }));
  expect(await screen.findByText("日ごとの推移")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("link", { name: "出力" }));
  expect(await screen.findByText("AI に渡す")).toBeInTheDocument();
  expect(screen.queryByText("日ごとの推移")).not.toBeInTheDocument();
  const preview = screen.getByLabelText<HTMLTextAreaElement>("出力のプレビュー");
  expect(preview.value).toContain("# 移動履歴 (2026年11月1日 〜 11月21日)");
});
