import { describe, expect, it } from "vitest";
import { prHealth, repoPrs } from "./pr-health";
import { pr } from "./__fixtures__/builders";

describe("prHealth", () => {
  const result = prHealth([
    { repo: "saltylvn/the-war-room", status: "ok", pullRequests: [pr("saltylvn/the-war-room", 3, "pass"), pr("saltylvn/the-war-room", 2, "pending"), pr("saltylvn/the-war-room", 8, "FAIL", true)] },
    { repo: "saltylvn/the-factory", status: "ok", pullRequests: [pr("saltylvn/the-factory", 9, "none"), pr("saltylvn/the-factory", 7, "FAIL"), pr("saltylvn/the-factory", 5, "pass", true)] },
    { repo: "saltylvn/gone", status: "unavailable", reason: "HTTP 404" },
  ]);

  it("orders human PRs FAIL, pending, none, pass", () => {
    expect(result.pullRequests.map((p) => `${p.repo}#${p.number}`)).toEqual([
      "saltylvn/the-factory#7",
      "saltylvn/the-war-room#2",
      "saltylvn/the-factory#9",
      "saltylvn/the-war-room#3",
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

describe("repoPrs", () => {
  const byRepo = repoPrs([
    { repo: "saltylvn/the-war-room", status: "ok", pullRequests: [pr("saltylvn/the-war-room", 3, "pass"), pr("saltylvn/the-war-room", 8, "FAIL", true), pr("saltylvn/the-war-room", 2, "FAIL")] },
    { repo: "saltylvn/the-factory", status: "ok", pullRequests: [] },
    { repo: "saltylvn/gone", status: "unavailable", reason: "HTTP 404" },
  ]);

  it("lists every PR of a repo (bots too), failing first, with open and failing counts", () => {
    const wr = byRepo.get("saltylvn/the-war-room");
    expect(wr?.status).toBe("ok");
    if (wr?.status !== "ok") return;
    expect(wr.pullRequests.map((p) => p.number)).toEqual([2, 8, 3]);
    expect(wr.open).toBe(3);
    expect(wr.failing).toBe(2);
    expect(byRepo.get("saltylvn/the-factory")).toEqual({ status: "ok", pullRequests: [], open: 0, failing: 0 });
  });

  it("keeps an unreadable repo's reason, and has no entry for unwatched repos", () => {
    expect(byRepo.get("saltylvn/gone")).toEqual({ status: "unavailable", reason: "HTTP 404" });
    expect(byRepo.has("saltylvn/other")).toBe(false);
  });
});
