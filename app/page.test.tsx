import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Page from "./page";

const html = renderToStaticMarkup(<Page />);

describe("War Room placeholder page", () => {
  it("has a top bar landmark and one main landmark", () => {
    expect(html).toMatch(/<header[^>]*>/);
    expect(html.match(/<main[\s>]/g)).toHaveLength(1);
  });

  it("has a skip link to the main content", () => {
    expect(html).toMatch(/<a[^>]*href="#main"[^>]*>Skip to main content<\/a>/);
    expect(html).toMatch(/<main[^>]*id="main"/);
  });

  it.each(["Roster", "Ops board", "PRs + CI", "Activity"])("has a labelled %s region", (name) => {
    const heading = new RegExp(`<h2 id="([a-z-]+)"[^>]*>${name.replace("+", "\\+")}</h2>`).exec(html);
    expect(heading?.[1]).toBeDefined();
    expect(html).toContain(`aria-labelledby="${heading?.[1]}"`);
  });

  it("has exactly one h1", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });
});
