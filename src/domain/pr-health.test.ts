import { describe, expect, it } from "vitest";
import { prHealth } from "./pr-health";
import { pr } from "./__fixtures__/builders";

describe("prHealth", () => {
  const result = prHealth([
    { repo: "saltylvn/war-room", status: "ok", pullRequests: [pr("saltylvn/war-room", 3, "pass"), pr("saltylvn/war-room", 2, "pending"), pr("saltylvn/war-room", 8, "FAIL", true)] },
    { repo: "saltylvn/factory", status: "ok", pullRequests: [pr("saltylvn/factory", 9, "none"), pr("saltylvn/factory", 7, "FAIL"), pr("saltylvn/factory", 5, "pass", true)] },
    { repo: "saltylvn/gone", status: "unavailable", reason: "HTTP 404" },
  ]);

  it("orders human PRs FAIL, pending, none, pass", () => {
    expect(result.pullRequests.map((p) => `${p.repo}#${p.number}`)).toEqual([
      "saltylvn/factory#7",
      "saltylvn/war-room#2",
      "saltylvn/factory#9",
      "saltylvn/war-room#3",
    ]);
  });

  it("groups bot PRs apart, failing first", () => {
    expect(result.bots.map((p) => p.number)).toEqual([8, 5]);
  });

  it("reports unreadable repos and totals", () => {
    expect(result.unavailable).toEqual([{ repo: "saltylvn/gone", reason: "HTTP 404" }]);
    expect(result.totals).toEqual({ open: 6, failing: 2, pending: 1, bots: 2 });
  });

  it("breaks CI ties by repo then number", () => {
    const tie = prHealth([
      { repo: "b/r", status: "ok", pullRequests: [pr("b/r", 1, "pass")] },
      { repo: "a/r", status: "ok", pullRequests: [pr("a/r", 2, "pass"), pr("a/r", 1, "pass")] },
    ]);
    expect(tie.pullRequests.map((p) => `${p.repo}#${p.number}`)).toEqual(["a/r#1", "a/r#2", "b/r#1"]);
  });

  it("handles no repos", () => {
    expect(prHealth([]).totals).toEqual({ open: 0, failing: 0, pending: 0, bots: 0 });
  });
});
