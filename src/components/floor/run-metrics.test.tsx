import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NOW } from "@/src/domain/__fixtures__/builders";
import type { DispatchLog } from "@/src/domain/run-metrics";
import { RunMetricsPanel } from "./run-metrics";

const log = (over: Partial<DispatchLog> = {}): DispatchLog => ({ runs: [], unreadable: 0, truncated: false, ...over });
const render = (runs: Parameters<typeof RunMetricsPanel>[0]["runs"]) => renderToStaticMarkup(<RunMetricsPanel runs={runs} now={NOW} />);

describe("RunMetricsPanel", () => {
  it("renders a semantic table with a caption, one row per agent, n/a for unreported metrics", () => {
    const html = render({
      status: "ok",
      data: log({
        unreadable: 2,
        runs: [
          {
            at: "2026-12-05T09:00:00Z",
            items: [
              { agent: "breacher", action: "build", ok: true, metrics: { dur: 420, tok: 12345, fix: 1, round: null }, ord: null },
              { agent: "team-alpha", action: "check", ok: true, metrics: null, ord: null },
            ],
          },
        ],
      }),
    });
    expect(html).toMatch(/<section aria-labelledby="run-metrics"/);
    expect(html).toMatch(/<table[\s\S]*<caption[^>]*>[^<]*last 7 days/i);
    expect(html).toMatch(/<th scope="col"[^>]*>Median duration<\/th>/);
    expect(html).toContain('data-agent="Breacher"');
    expect(html).toContain("Team Alpha");
    expect(html).toContain("7 min");
    expect(html).toContain("12,345");
    expect(html).toContain("n/a");
    expect(html).toContain("2 unreadable");
    // The scroll container is keyboard reachable.
    expect(html).toMatch(/<div[^>]*tabindex="0"[^>]*>\s*<table/);
  });

  it("shows an empty state when there are no runs", () => {
    const html = render({ status: "ok", data: log() });
    expect(html).toContain("No dispatch runs in the last 7 days.");
    expect(html).not.toContain("<table");
    expect(html).not.toContain("unreadable");
  });

  it("says when Linear had more runs than one page (totals may be low), with or without rows", () => {
    const run = { at: "2026-12-05T09:00:00Z", items: [{ agent: "recon", action: "research", ok: true, metrics: null, ord: null }] };
    expect(render({ status: "ok", data: log({ truncated: true, runs: [run] }) })).toContain("More runs than one page: totals may be low.");
    expect(render({ status: "ok", data: log({ truncated: true }) })).toContain("more runs than one page: totals may be low");
    expect(render({ status: "ok", data: log({ runs: [run] }) })).not.toMatch(/more runs than one page/i);
  });

  it("shows a notice when the log can't be read, and nothing when not loaded", () => {
    expect(render({ status: "unavailable", reason: "rate limited" })).toContain("Linear unavailable: rate limited");
    expect(render(undefined)).toBe("");
  });
});
