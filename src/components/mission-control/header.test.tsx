import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HeaderCounts } from "@/src/domain/mission-control";
import { KILL_SWITCH_UNKNOWN, type KillSwitch } from "@/src/domain/model";
import { Header } from "./header";

const counts: HeaderCounts = { activeAgents: 2, openPrs: 3, redCi: 0, needsCommander: 1, attention: true };
const FETCHED_AT = "2026-12-11T12:00:00Z";
const render = (props: { killSwitch?: KillSwitch; staleSince?: string; sampleData?: boolean } = {}) =>
  renderToStaticMarkup(<Header counts={counts} fetchedAt={FETCHED_AT} {...props} />);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const ON: KillSwitch = { on: true, reason: "runaway spend", since: "2026-12-11T10:00:00Z", reportedAt: "2026-12-11T10:00:05Z" };
const OFF: KillSwitch = { on: false, reason: null, since: null, reportedAt: "2026-12-11T11:30:00Z" };

describe("Header: sample data is labelled", () => {
  it("says so in words, inside the header, when the page shows sample data", () => {
    const h = render({ sampleData: true });
    expect(h.match(/data-sample-data/g)).toHaveLength(1);
    expect(h.indexOf("data-sample-data")).toBeGreaterThan(h.indexOf("<header"));
    expect(h.indexOf("data-sample-data")).toBeLessThan(h.indexOf("</header>"));
    expect(text(h)).toContain("Demo · sample data, not live");
  });

  it("draws nothing for live data", () => {
    expect(render({ sampleData: false })).not.toContain("data-sample-data");
    expect(render({ sampleData: false })).toBe(render());
  });
});

describe("Header: kill switch and stale banner are optional", () => {
  it("with neither prop it renders nothing new: no badge, no banner, no status region", () => {
    const h = render();
    expect(h).not.toContain("data-kill-switch");
    expect(h).not.toContain("data-stale");
    expect(h).not.toContain('role="status"');
    expect(text(h)).not.toMatch(/Kill switch|Stale/);
    expect(h).toContain("Active agents");
    expect(h).toContain("Updated");
    expect(render({ killSwitch: undefined, staleSince: undefined })).toBe(h);
  });

  it("shows the kill switch badge inside the header, once, in each state", () => {
    for (const [k, state] of [[ON, "on"], [OFF, "off"], [KILL_SWITCH_UNKNOWN, "unknown"]] as const) {
      const h = render({ killSwitch: k });
      expect(h.match(/data-kill-switch=/g), state).toHaveLength(1);
      expect(h).toContain(`data-kill-switch="${state}"`);
      expect(h.indexOf("data-kill-switch")).toBeGreaterThan(h.indexOf("<header"));
      expect(h.indexOf("data-kill-switch")).toBeLessThan(h.indexOf("</header>"));
    }
    expect(text(render({ killSwitch: ON }))).toContain("Kill switch ON runaway spend");
    expect(text(render({ killSwitch: OFF }))).toContain("Kill switch off");
    expect(text(render({ killSwitch: KILL_SWITCH_UNKNOWN }))).toContain("Kill switch: unknown");
  });

  it("shows the stale banner when staleSince is given, with the UTC time", () => {
    const h = render({ staleSince: "2026-12-11T11:42:30Z" });
    expect(h.match(/data-stale/g)).toHaveLength(1);
    expect(text(h)).toContain("Stale: GitHub unreachable since 11:42 UTC");
    expect(h.indexOf("data-stale")).toBeLessThan(h.indexOf("</header>"));
  });

  it("keeps the header's own content (counts, updated time) when both are shown", () => {
    const h = render({ killSwitch: ON, staleSince: "2026-12-11T11:42:30Z" });
    expect(text(h)).toMatch(/Needs Commander\s*1/);
    expect(h).toContain("<time dateTime=\"2026-12-11T12:00:00Z\">12:00 UTC</time>");
    expect(h.match(/role="status"/g)).toHaveLength(2);
  });
});
