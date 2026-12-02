import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vite-plus/test";

import { App } from "#/app";

vi.mock("#/components/timeline-map", () => ({ TimelineMap: () => null }));
vi.mock("#/components/route-replay-map", () => ({ RouteReplayMap: () => null }));

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

test("ページを切り替えても期間とデータを共有する", async () => {
  render(<App />);

  fireEvent.click(await screen.findByRole("button", { name: "サンプルで試す" }));

  expect(await screen.findByRole("heading", { level: 1, name: "概要" })).toBeInTheDocument();
  expect(screen.getByText("地図")).toBeInTheDocument();
  expect(screen.queryByText("日ごとの推移")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("link", { name: "場所" }));
  expect(window.location.pathname).toBe("/places");
  expect(await screen.findByText("日ごとの推移")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "場所" })).toHaveAttribute("aria-current", "page");

  fireEvent.click(screen.getByRole("link", { name: "再生" }));
  expect(await screen.findByRole("button", { name: "再生" })).toBeInTheDocument();
  expect(screen.getByRole("slider", { name: "再生位置" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("link", { name: "出力" }));
  expect(screen.getByText("AI に渡す")).toBeInTheDocument();

  const preview = screen.getByLabelText<HTMLTextAreaElement>("出力のプレビュー");
  expect(preview.value.startsWith('{"semanticSegments":[')).toBe(true);
  expect(preview.value).toContain('"timelinePath"');

  fireEvent.click(screen.getByRole("checkbox", { name: "timelinePath" }));

  await waitFor(() => {
    expect(preview.value).not.toContain('"timelinePath"');
  });
});
