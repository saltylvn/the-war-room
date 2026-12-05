import { afterEach, describe, expect, it, vi } from "vitest";
import { startAutoRefresh } from "./auto-refresh-timer";

afterEach(() => vi.useRealTimers());

describe("startAutoRefresh", () => {
  it("refreshes every interval while visible, skips while hidden, stops on cleanup", () => {
    vi.useFakeTimers();
    let hidden = false;
    const refresh = vi.fn();
    const stop = startAutoRefresh(refresh, () => hidden, 60_000);
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    hidden = true;
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    hidden = false;
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    stop();
    vi.advanceTimersByTime(120_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
