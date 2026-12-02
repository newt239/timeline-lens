import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";

import { App } from "#/app";

vi.mock("#/components/timeline-map", () => ({ TimelineMap: () => null }));

test("サンプルデータを読み込むと 1 ページに統計と元データの出力が並ぶ", async () => {
  render(<App />);

  fireEvent.click(await screen.findByRole("button", { name: "サンプルで試す" }));

  expect(await screen.findByText("日ごとの推移")).toBeInTheDocument();
  expect(screen.getByText("AI に渡す")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "出力" })).toHaveAttribute("href", "#export");

  const preview = screen.getByLabelText<HTMLTextAreaElement>("出力のプレビュー");
  expect(preview.value.startsWith('{"semanticSegments":[')).toBe(true);
  expect(preview.value).toContain('"timelinePath"');

  fireEvent.click(screen.getByRole("checkbox", { name: "timelinePath" }));

  await waitFor(() => {
    expect(preview.value).not.toContain('"timelinePath"');
  });
});
