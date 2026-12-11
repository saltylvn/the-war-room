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
  QUEUE_ISSUES_URL,
  SETTINGS_PATH,
  SETTINGS_URL,
  SIGNER_TAGS,
  ticketUrl,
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

describe("links built from the queue's own facts", () => {
  it("the issue list and the settings file are on the queue repo, under the allowed prefix", () => {
    expect(QUEUE_ISSUES_URL).toBe("https://github.com/saltylvn/the-factory/issues");
    expect(SETTINGS_URL).toBe("https://github.com/saltylvn/the-factory/blob/main/ops/factory-settings.md");
    for (const url of [QUEUE_ISSUES_URL, SETTINGS_URL]) expect(url.startsWith(ALLOWED_LINK_PREFIX)).toBe(true);
  });

  it("a ticket's page comes from its GH-<n> id alone", () => {
    expect(ticketUrl("GH-198")).toBe("https://github.com/saltylvn/the-factory/issues/198");
    expect(ticketUrl("GH-1")).toBe("https://github.com/saltylvn/the-factory/issues/1");
  });

  it.each(["", "GH-", "GH-0", "GH-01", "GH-1a", "gh-1", " GH-1", "GH-1 ", "GH-1/../../x", "GH-1?x=1", "GH--1", "OPS-1", "https://evil.example/GH-1", "GH-1234567890", "GH-1\nGH-2"])("%j is not a ticket id: no link", (id) => {
    expect(ticketUrl(id)).toBeNull();
  });
});
