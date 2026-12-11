import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KILL_SWITCH_UNKNOWN, type KillSwitch } from "@/src/domain/model";
import { KillSwitchBadge, StaleBanner } from "./header-status";

const ON: KillSwitch = { on: true, reason: "runaway spend", since: "2026-12-11T10:00:00Z", reportedAt: "2026-12-11T10:00:05Z" };
const OFF: KillSwitch = { on: false, reason: null, since: null, reportedAt: "2026-12-11T11:30:00Z" };

const badge = (k: KillSwitch) => renderToStaticMarkup(<KillSwitchBadge killSwitch={k} />);
const text = (h: string) => h.replace(/<[^>]+>/g, "");
const tags = (h: string) => [...h.matchAll(/<([a-z][a-z0-9]*)/gi)].map((m) => m[1]);

describe("KillSwitchBadge: ON", () => {
  const h = badge(ON);

  it("is a status region in Sentinel red that says Kill switch ON in words", () => {
    expect(h).toMatch(/^<div[^>]*role="status"[^>]*data-kill-switch="on"/);
    expect(h).toMatch(/data-tone="sentinel"[^>]*>Kill switch ON</);
  });

  it("shows the reason, when it was thrown and when it was last reported, as plain text", () => {
    expect(text(h)).toBe("Kill switch ON runaway spend since 2026-12-11 10:00 UTC last reported 2026-12-11 10:00 UTC");
    expect(h).toContain("<time dateTime=\"2026-12-11T10:00:00Z\">2026-12-11 10:00 UTC</time>");
    expect(h).toContain("<time dateTime=\"2026-12-11T10:00:05Z\">");
  });

  it("copes with a report that has no reason, since or reportedAt", () => {
    const bare = badge({ on: true, reason: null, since: null, reportedAt: null });
    expect(text(bare)).toBe("Kill switch ON");
    expect(bare).toContain('data-kill-switch="on"');
  });

  it("renders an injection-shaped reason as inert plain text", () => {
    const evil = '<script>alert(1)</script><img src=x onerror=alert(1)> [x](javascript:alert(1)) "><a href="https://evil.example">x</a>';
    const out = badge({ ...ON, reason: evil } as KillSwitch);
    expect(tags(out)).not.toContain("script");
    expect(tags(out)).not.toContain("img");
    expect(tags(out)).not.toContain("a");
    expect([...out.matchAll(/<[^>]*>/g)].filter((m) => /href|onerror|src=/i.test(m[0]))).toEqual([]);
    expect(out).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(out).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(out).toContain("wrap-anywhere");
  });

  it("drops a since or reportedAt that is not an ISO time instead of printing it", () => {
    const out = badge({ ...ON, since: "<b>yesterday</b>", reportedAt: "soon" } as KillSwitch);
    expect(text(out)).toBe("Kill switch ON runaway spend");
    expect(out).not.toContain("<b>");
    expect(out).not.toContain("<time");
  });
});

describe("KillSwitchBadge: OFF", () => {
  const h = badge(OFF);

  it("is a calm status that says Kill switch off with when it was last reported", () => {
    expect(h).toMatch(/^<div[^>]*role="status"[^>]*data-kill-switch="off"/);
    expect(text(h)).toBe("Kill switch off last reported 2026-12-11 11:30 UTC");
  });

  it("is not styled in Sentinel red", () => {
    expect(h).toMatch(/data-tone="neutral"/);
    expect(h).not.toContain("sentinel");
    expect(h).not.toMatch(/bg-red|text-red/);
  });

  it("shows no last reported when none is known", () => {
    expect(text(badge({ on: false, reason: null, since: null, reportedAt: null }))).toBe("Kill switch off");
  });
});

describe("KillSwitchBadge: UNKNOWN", () => {
  const h = badge(KILL_SWITCH_UNKNOWN);

  it("says Kill switch: unknown, in a status region", () => {
    expect(h).toMatch(/^<div[^>]*role="status"[^>]*data-kill-switch="unknown"/);
    expect(text(h)).toContain("Kill switch: unknown");
  });

  it("never reads or looks like off or on", () => {
    expect(text(h)).not.toMatch(/off|ON\b/);
    expect(h).not.toContain('data-kill-switch="off"');
    expect(h).not.toContain("sentinel");
    // Neutral like off, but a dashed outline and a "?" mark tell them apart without colour.
    expect(h).toMatch(/border-dashed/);
    expect(h).toMatch(/<span aria-hidden="true">\?<\/span>/);
  });

  it("shows no times", () => {
    expect(h).not.toContain("<time");
    expect(h).not.toContain("last reported");
  });

  it("is the same for any unknown value, not only the shared constant", () => {
    expect(badge({ on: null })).toBe(h);
  });
});

describe("StaleBanner", () => {
  const h = renderToStaticMarkup(<StaleBanner since="2026-12-11T09:07:41.123Z" />);

  it("is a status region saying GitHub has been unreachable since the UTC time", () => {
    expect(h).toMatch(/^<p[^>]*role="status"[^>]*data-stale=""/);
    expect(text(h)).toBe("Stale: GitHub unreachable since 09:07 UTC");
    expect(h).toContain('<time dateTime="2026-12-11T09:07:41.123Z">09:07 UTC</time>');
  });

  it("formats the same time the same way whatever the machine's timezone is (UTC only)", () => {
    expect(text(renderToStaticMarkup(<StaleBanner since="2026-12-11T23:59:00Z" />))).toBe("Stale: GitHub unreachable since 23:59 UTC");
  });

  it("says Stale in words (not colour alone) and is neutral, not Sentinel red", () => {
    expect(h).not.toMatch(/bg-red|text-red|sentinel/);
    expect(h).toContain("Stale:");
  });

  it("drops the time rather than printing a value that is not an ISO time", () => {
    const out = renderToStaticMarkup(<StaleBanner since="<b>x</b>" />);
    expect(text(out)).toBe("Stale: GitHub unreachable");
    expect(out).not.toContain("<b>");
    expect(out).not.toContain("<time");
  });
});

describe("KillSwitchBadge: untrusted reason", () => {
  const BIDI = String.fromCharCode(0x202e), ZERO = String.fromCharCode(0x200b), BELL = String.fromCharCode(7);
  const hostile: KillSwitch = { on: true, reason: "run" + BIDI + "away" + ZERO + " spend" + BELL, since: "2026-12-11T10:00:00Z", reportedAt: "2026-12-11T10:00:05Z" };
  it("never prints bidi, zero-width or control characters from the reason", () => {
    const html = badge(hostile);
    expect(html).not.toContain(BIDI);
    expect(html).not.toContain(ZERO);
    expect(html).not.toContain(BELL);
    expect(text(html)).toContain("runaway spend");
  });
  it("isolates the reason so it cannot reorder the since and last-reported text after it", () => {
    expect(badge(hostile)).toMatch(/<bdi[^>]*>runaway spend<\/bdi>/);
  });
  it("drops a reason that is only unsafe characters", () => {
    const html = badge({ ...hostile, reason: BIDI + ZERO + BELL });
    expect(html).not.toContain("<bdi");
    expect(text(html)).toContain("Kill switch ON");
  });
});
