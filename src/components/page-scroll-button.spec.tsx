import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { PageScrollButton } from "#/components/page-scroll-button";

const setLayout = (scrollHeight: number, scrollY: number) => {
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(scrollHeight);
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(800);
  vi.spyOn(window, "scrollY", "get").mockReturnValue(scrollY);
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("一番下までは下へ、一番下ではトップへスクロールする", () => {
  const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  setLayout(1400, 0);
  render(<PageScrollButton />);
  fireEvent.click(screen.getByRole("button", { name: "一番下へスクロール" }));
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 1400 });

  setLayout(1400, 600);
  act(() => {
    window.dispatchEvent(new Event("scroll"));
  });
  fireEvent.click(screen.getByRole("button", { name: "トップへスクロール" }));
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 });
});

test("スクロールできないページには表示しない", () => {
  setLayout(800, 0);
  render(<PageScrollButton />);
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});
