import { describe, expect, it, vi } from "vitest";
import { LinearError } from "@/src/adapters/linear/linear-adapter";
import type { TicketActivityLog } from "@/src/domain/ticket-activity";
import { ACTIVITY_TTL_MS, createActivityLoader, fixtureActivity } from "./load-ticket-activity";

const log: TicketActivityLog = { since: "2026-11-01T20:00:00.000Z", tickets: [], truncated: false };

describe("createActivityLoader", () => {
  it("its own source with a 15-minute cache, not the 30-second load", async () => {
    expect(ACTIVITY_TTL_MS).toBe(15 * 60_000);
    let t = 0;
    const read = vi.fn(async () => log);
    const load = createActivityLoader({ read, now: () => t });
    expect(await load()).toEqual({ status: "ok", data: log });
    t = 60_000;
    await load();
    t = ACTIVITY_TTL_MS - 1;
    await load();
    expect(read).toHaveBeenCalledTimes(1);
    t = ACTIVITY_TTL_MS;
    await load();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("a failing read is unavailable with a safe reason, logs only the kind, and is asked again next load", async () => {
    const logFn = vi.fn();
    const read = vi.fn<() => Promise<TicketActivityLog>>().mockRejectedValueOnce(new LinearError("rate_limit", "secret detail")).mockResolvedValue(log);
    const load = createActivityLoader({ read, now: () => 0, log: logFn });
    expect(await load()).toEqual({ status: "unavailable", reason: "rate limited" });
    expect(logFn).toHaveBeenCalledWith("activity unavailable: rate_limit");
    expect(await load()).toEqual({ status: "ok", data: log });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("fixture mode reads the committed fixture through the real adapter, unsigned text dropped", async () => {
    const data = await fixtureActivity(new Date("2026-12-08T20:00:00.000Z"));
    expect(data.tickets.map((t) => t.id)).toEqual(["OPS-131", "OPS-90"]);
    expect(JSON.stringify(data)).not.toContain("PRIVATE");
  });
});
