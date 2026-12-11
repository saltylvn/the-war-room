import { describe, expect, it } from "vitest";
import { SIGNERS } from "@/src/domain/ticket-activity";
import { DONE_WINDOW_MS } from "@/src/domain/ops-board";
import { PROJECTS } from "./projects";
import { WATCHED_REPOS } from "./repos";
import {
  ALLOWED_LINK_PREFIX,
  DONE_WINDOW_DAYS,
  QUEUE_ISSUES,
  QUEUE_REPO,
  SENTINEL_LOGIN,
  SETTINGS_PATH,
  SIGNER_TAGS,
} from "./github";

describe("the work queue's GitHub facts", () => {
  it("names the queue repo, the Factory's own", () => {
    expect(QUEUE_REPO).toEqual({ owner: "saltylvn", name: "the-factory", full: "saltylvn/the-factory" });
    expect(PROJECTS.find((p) => p.project === "Factory")?.repo).toBe(QUEUE_REPO.full);
    expect(WATCHED_REPOS).toContain(QUEUE_REPO.full);
  });

  it("numbers the three log issues once each", () => {
    expect(QUEUE_ISSUES).toEqual({ dispatchLog: 188, decisionLog: 189, evalLog: 190 });
    const numbers = Object.values(QUEUE_ISSUES);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("knows Sentinel's login, the settings path and the one link prefix", () => {
    expect(SENTINEL_LOGIN).toBe("factory-sentinel-agent[bot]");
    expect(SETTINGS_PATH).toBe("ops/factory-settings.md");
    expect(ALLOWED_LINK_PREFIX).toBe("https://github.com/saltylvn/");
    for (const repo of WATCHED_REPOS) expect(`https://github.com/${repo}/pull/1`.startsWith(ALLOWED_LINK_PREFIX)).toBe(true);
  });

  it("has one Done window: the domain's, in days", () => {
    expect(DONE_WINDOW_DAYS).toBe(7);
    expect(DONE_WINDOW_MS).toBe(DONE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  });

  it("lists the five signer tags the agents sign with, bracketed, matching the domain's signers", () => {
    expect(SIGNER_TAGS).toEqual(["[Breacher]", "[Sentinel]", "[Recon]", "[Planner]", "[Overwatch]"]);
    expect(SIGNER_TAGS.map((t) => t.slice(1, -1)).sort()).toEqual(SIGNERS.filter((s) => s !== "Commander").sort());
  });
});
