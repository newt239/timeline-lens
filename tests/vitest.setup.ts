import "@testing-library/jest-dom/vitest";

process.env.TZ = "Asia/Tokyo";

class ResizeObserverStub {
  public observe() {
    return this;
  }

  public unobserve() {
    return this;
  }

  public disconnect() {
    return this;
  }
}

globalThis.ResizeObserver ??= ResizeObserverStub;
