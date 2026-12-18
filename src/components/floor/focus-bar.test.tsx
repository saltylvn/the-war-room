import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { groupByProject } from "@/src/domain/floor";
import { buildLoop } from "@/src/domain/loop";
import { BACKLOG, mission, NOW } from "@/src/domain/__fixtures__/builders";
import { FocusBar } from "./focus-bar";

const rows = groupByProject(
  buildLoop([mission("GH-1", BACKLOG, { project: "frisco" }), mission("GH-2", BACKLOG, { project: null })], [], NOW),
  { status: "ok", data: ["saltylvn/scope"] },
);
const render = (focus: Parameters<typeof FocusBar>[0]["focus"]) => renderToStaticMarkup(<FocusBar rows={rows} focus={focus} />);

describe("FocusBar", () => {
  it("links every registry project to its focused view, the Factory last; no link for Unassigned", () => {
    const html = render({ kind: "all" });
    const order = [...html.matchAll(/data-focus="([^"]+)"/g)].map((m) => m[1]);
    expect(order.at(-1)).toBe("Factory");
    expect(order).not.toContain("Unassigned");
    expect(html).toContain('href="?project=frisco"');
    expect(html).toContain('href="?project=war-room"');
  });

  it("marks the current view, and says counts and on-hold in each link's name", () => {
    expect(render({ kind: "all" })).toMatch(/<a aria-current="page"[^>]*href="\/">All projects<\/a>/);
    const focused = render({ kind: "project", project: "frisco", repo: "saltylvn/frisco" });
    expect(focused).toMatch(/aria-current="page"[^>]*aria-label="frisco: 1 open ticket\. Plan 1, Approve 0/);
    expect(focused).toContain("scope: 0 open tickets, on hold.");
  });

  it("is links only: nothing to submit", () => {
    expect(render({ kind: "all" })).not.toMatch(/<(form|button|input|select)/);
  });
});
