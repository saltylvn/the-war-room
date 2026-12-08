import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DashboardData } from "@/src/data/load-dashboard";
import { FloorFooter } from "./footer";

const render = (merged: DashboardData["merged"]) => renderToStaticMarkup(<FloorFooter merged={merged} />);
const ok = render({ status: "ok", data: { status: "ok", total: 44 } });

/** A stat's big number, by its label. */
const stat = (h: string, label: string) => new RegExp(`<dd[^>]*>([^<]*)</dd><dt[^>]*>${label}</dt>`).exec(h)?.[1];

describe("FloorFooter", () => {
  it("shows the three stats as big Aspekta-300 numbers", () => {
    expect(stat(ok, "PRs merged")).toBe("44");
    expect(stat(ok, "named agents")).toBe("5");
    expect(stat(ok, "extra spend")).toBe("$0");
    expect(ok).toMatch(/<dd class="[^"]*font-light[^"]*"/);
  });

  it("shows the three rules as mono hairline pills", () => {
    const chips = [...ok.matchAll(/<li class="([^"]*)"[^>]*>([^<]*)<\/li>/g)];
    expect(chips.map((m) => m[2])).toEqual(["human approves every merge", "one kill switch", "daily run caps"]);
    for (const [, cls] of chips) expect(cls).toMatch(/font-mono.*rounded-full.*border/);
    expect(ok).toMatch(/<ul[^>]*aria-label="Operating rules"/);
  });

  it("a partial count shows a dash and names the repos it could not read", () => {
    const h = render({ status: "ok", data: { status: "partial", failed: ["saltylvn/mesa", "saltylvn/scope"] } });
    expect(stat(h, "PRs merged")).toBe("—");
    expect(h).toContain("Merged count not shown: could not read saltylvn/mesa, saltylvn/scope.");
  });

  it("GitHub down shows a dash and the reason", () => {
    const h = render({ status: "unavailable", reason: "rate limited" });
    expect(stat(h, "PRs merged")).toBe("—");
    expect(h).toContain("Merged count not shown: GitHub rate limited.");
  });
});
