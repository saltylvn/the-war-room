import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SetupView } from "@/src/domain/setup";
import { SetupPanel } from "./setup-panel";

const view = (over: Partial<SetupView> = {}): SetupView => ({
  settings: { version: 1, mode: "guarded", repos: { "saltylvn/the-factory": "guarded", "saltylvn/benchmark": "off" }, updatedAt: "2026-12-08T00:00:00Z" },
  canWrite: true,
  factoryFirst: true,
  buildsToday: 4,
  ...over,
});
/** The <input> tag for one radio option, whatever its attribute order. */
const radio = (html: string, name: string, value: string) => html.match(new RegExp(`<input[^>]*name="${name}"[^>]*value="${value}"[^>]*>`))?.[0] ?? "";
const render = (v: SetupView) => renderToStaticMarkup(<SetupPanel setup={{ status: "ok", data: v }} action={vi.fn()} />);

describe("SetupPanel", () => {
  it("guarded: both modes with their subtitles, guarded checked, today's builds against the mode cap", () => {
    const html = render(view());
    expect(html).toContain("Human in the loop: you approve every merge");
    expect(html).toContain("Human on the loop: you&#x27;re called only for risky changes");
    expect(radio(html, "mode", "guarded")).toContain('checked=""');
    expect(html).toContain("4 / 6</span> mode cap");
    expect(html).toContain("sprint cap may be higher");
    expect(html).toContain(">Save</button>");
  });

  it("asks for the passphrase in a labelled password field that is never prefilled", () => {
    const html = render(view());
    const input = html.match(/<input[^>]*id="setup-passphrase"[^>]*>/)?.[0] ?? "";
    expect(html).toContain('<label for="setup-passphrase"');
    expect(input).toContain('type="password"');
    expect(input).toContain('autoComplete="off"');
    expect(input).toContain('required=""');
    expect(input).not.toMatch(/value="[^"]/);
  });

  it("express: the cap is 10 and express is checked", () => {
    const html = render(view({ settings: { ...view().settings, mode: "express" } }));
    expect(radio(html, "mode", "express")).toContain('checked=""');
    expect(html).toContain("4 / 10</span> mode cap");
  });

  it("groups repos into active and on hold; held repos can resume; locks show with the reason", () => {
    const html = render(view());
    expect(html).toContain("On hold (1)");
    expect(html.indexOf("benchmark")).toBeGreaterThan(html.indexOf("On hold (1)"));
    expect(html).toContain(">Resume (Guarded)</button>");
    expect(html).toContain("Locked: The factory repo can never be prototype.");
    expect(radio(html, "repo-saltylvn-the-factory", "prototype")).toContain('disabled=""');
    expect(radio(html, "repo-saltylvn-the-factory", "prototype")).toContain('aria-describedby="lock-saltylvn-the-factory"');
    expect(radio(html, "repo-saltylvn-the-factory", "guarded")).not.toContain("aria-describedby");
    expect(radio(html, "repo-saltylvn-benchmark", "off")).toContain('checked=""');
    expect(html).toContain("Locked: Product repos are locked while Factory-first is on.");
  });

  it("without the write key: read-only notice, every control disabled, no save button", () => {
    const html = render(view({ canWrite: false, buildsToday: null }));
    expect(html).toContain("Setup is read-only: LINEAR_SETTINGS_KEY or SETUP_PASSPHRASE is not set.");
    expect(html).not.toContain("setup-passphrase");
    expect(html).toMatch(/<fieldset disabled=""/);
    expect(html).not.toContain(">Save</button>");
    expect(html).toContain("n/a / 6");
  });

  it("an unreadable settings doc is a notice", () => {
    const html = renderToStaticMarkup(<SetupPanel setup={{ status: "unavailable", reason: "rate limited" }} action={vi.fn()} />);
    expect(html).toContain("Factory settings unavailable: rate limited");
  });
});
