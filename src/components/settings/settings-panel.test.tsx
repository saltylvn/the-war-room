import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Source } from "@/src/data/load-dashboard";
import type { FactorySettings } from "@/src/domain/settings";
import { SettingsPanel } from "./settings-panel";

const settings = (over: Partial<FactorySettings> = {}): FactorySettings => ({
  version: 1,
  mode: "guarded",
  repos: { "saltylvn/the-factory": "guarded", "saltylvn/the-war-room": "express", "saltylvn/benchmark": "off" },
  updatedAt: "2026-12-10T00:00:00Z",
  ...over,
});
const render = (s: Source<FactorySettings>, buildsToday: number | null = 4) => renderToStaticMarkup(<SettingsPanel settings={s} buildsToday={buildsToday} />);
const ok = (over: Partial<FactorySettings> = {}, buildsToday: number | null = 4) => render({ status: "ok", data: settings(over) }, buildsToday);

describe("SettingsPanel (read-only)", () => {
  it("is a labelled region named Settings, with the mode in words and today's builds against the mode cap", () => {
    const html = ok();
    expect(html).toMatch(/<section[^>]*aria-labelledby="settings"/);
    expect(html).toMatch(/<h2 id="settings"[^>]*>Settings · mode and repos<\/h2>/);
    expect(html).toContain("Guarded");
    expect(html).toContain("Human in the loop: you approve every merge");
    expect(html).toContain("4 / 6</span> mode cap");
    expect(html).toContain("sprint cap may be higher");
  });

  it("express: the cap is 10", () => {
    const html = ok({ mode: "express" });
    expect(html).toContain("Express");
    expect(html).toContain("Human on the loop: you&#x27;re called only for risky changes");
    expect(html).toContain("4 / 10</span> mode cap");
  });

  it("builds today that could not be counted read n/a", () => {
    expect(ok({}, null)).toContain("n/a / 6");
  });

  it("lists each repo with its setting, active first and the repos on hold in their own group", () => {
    const html = ok();
    expect(html).toContain("Active repos");
    expect(html).toContain("On hold (1)");
    expect(html.indexOf("the-war-room")).toBeLessThan(html.indexOf("On hold (1)"));
    expect(html.indexOf("benchmark")).toBeGreaterThan(html.indexOf("On hold (1)"));
    expect(html).toMatch(/the-war-room<\/span>[^]*?Express/);
    expect(html).toMatch(/benchmark<\/span>[^]*?On hold/);
  });

  it("says where the settings change: in the Factory repo's file, through a pull request, with a link built from the repo's own path", () => {
    const html = ok();
    expect(html).toContain("ops/factory-settings.md");
    expect(html).toContain("pull request");
    expect(html).toContain('href="https://github.com/saltylvn/the-factory/blob/main/ops/factory-settings.md"');
  });

  it("changes nothing: no form, no input, no button, no passphrase", () => {
    const html = ok();
    for (const tag of ["<form", "<input", "<button", "<select", "<textarea", "passphrase", "action="]) expect(html).not.toContain(tag);
  });

  it("shows when the file was last updated", () => {
    expect(ok()).toContain('<time dateTime="2026-12-10T00:00:00Z">2026-12-10</time>');
  });

  it("a repo the file does not list reads as guarded (the Factory's rule)", () => {
    expect(ok({ repos: {} })).toMatch(/the-war-room<\/span>[^]*?Guarded/);
  });

  it("an unreadable settings file is a notice that names the reason", () => {
    const html = render({ status: "unavailable", reason: "rate limited" });
    expect(html).toContain("Factory settings unavailable: rate limited");
    expect(html).not.toContain("<form");
  });
});
