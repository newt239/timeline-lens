import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { App } from "#/app";

vi.mock("#/features/overview/timeline-map", () => ({ TimelineMap: () => null }));
vi.mock("#/features/replay/route-replay-map", () => ({ RouteReplayMap: () => null }));

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});

afterEach(cleanup);

test("ページを切り替えても期間とデータを共有する", async () => {
  await act(async () => {
    render(<App />);
  });

  const sampleButton = await screen.findByRole("button", { name: "サンプルで試す" });
  await act(async () => {
    fireEvent.click(sampleButton);
  });

  expect(await screen.findByRole("heading", { level: 1, name: "概要" })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "地図" })).toBeInTheDocument();
  expect(screen.queryByText("日ごとの推移")).not.toBeInTheDocument();

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "1日" }));
  });
  expect(window.location.search).toBe("?from=2026-11-21&to=2026-11-21");
  expect(screen.getByRole("link", { name: "場所" })).toHaveAttribute(
    "href",
    "/places?from=2026-11-21&to=2026-11-21",
  );

  fireEvent.click(screen.getByRole("link", { name: "場所" }));
  expect(window.location.pathname).toBe("/places");
  expect(window.location.search).toBe("?from=2026-11-21&to=2026-11-21");
  expect(await screen.findByText("日ごとの推移")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "場所" })).toHaveAttribute("aria-current", "page");

  fireEvent.click(screen.getByRole("link", { name: "再生" }));
  expect(await screen.findByRole("button", { name: "再生" })).toBeInTheDocument();
  expect(screen.getByRole("slider", { name: "再生位置" })).toBeInTheDocument();

  await act(async () => {
    fireEvent.click(screen.getByRole("link", { name: "出力" }));
  });
  expect(await screen.findByText("AI に渡す")).toBeInTheDocument();

  const preview = screen.getByLabelText<HTMLTextAreaElement>("出力のプレビュー");
  expect(preview.value.startsWith('{"semanticSegments":[')).toBe(true);
  expect(preview.value).toContain('"timelinePath"');

  fireEvent.click(screen.getByRole("button", { name: "フィルター" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "timelinePath" }));

  await waitFor(() => {
    expect(preview.value).not.toContain('"timelinePath"');
  });
});

test("サンプルの表示中は確認ダイアログを出さずに消去する", async () => {
  await act(async () => {
    render(<App />);
  });
  await act(async () => {
    fireEvent.click(await screen.findByRole("button", { name: "サンプルで試す" }));
  });
  await act(async () => {
    fireEvent.click(await screen.findByRole("button", { name: "データを消去" }));
  });

  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "サンプルで試す" })).toBeInTheDocument();
});
