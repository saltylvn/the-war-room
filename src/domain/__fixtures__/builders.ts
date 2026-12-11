// Test builders for domain tests (not shipped to the page).
import type { ActivityItem, Mission } from "@/src/domain/model";
import type { PullRequestSummary } from "@/src/domain/model";

export const NOW = new Date("2026-12-05T12:00:00.000Z");
export const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

export function mission(id: string, state: [name: string, type: string], over: Partial<Mission> = {}): Mission {
  return {
    id,
    title: `Mission ${id}`,
    state: { name: state[0], type: state[1] },
    project: "War Room",
    projectUrl: "https://github.com/saltylvn/the-war-room",
    labels: [],
    agent: null,
    assignee: null,
    updatedAt: hoursAgo(1),
    startedAt: null,
    url: `https://github.com/saltylvn/the-factory/issues/${id.replace(/^\D+/, "")}`,
    holdReason: null,
    ...over,
  };
}

export const BACKLOG: [string, string] = ["Backlog", "backlog"];
export const TODO: [string, string] = ["Todo", "unstarted"];
export const IN_PROGRESS: [string, string] = ["In Progress", "started"];
export const IN_REVIEW: [string, string] = ["In Review", "started"];
export const NEEDS_COMMANDER: [string, string] = ["Needs Commander", "started"];
export const DONE: [string, string] = ["Done", "completed"];
export const CANCELED: [string, string] = ["Canceled", "canceled"];

export const comment = (excerpt: string, createdAt: string, issue: string | null = "SLTY-1"): ActivityItem => ({
  issue,
  author: "Tyler",
  excerpt,
  createdAt,
});

/** A Sentinel review round as the board adapter gives it: `verified` is true only for the Sentinel App's own account. */
export const review = (excerpt: string, createdAt: string, issue: string | null = "SLTY-1", verified = true): ActivityItem => ({
  issue,
  author: verified ? "Sentinel" : "Sentinel (unverified)",
  excerpt,
  createdAt,
  verified,
});

export function pr(repo: string, number: number, ci: PullRequestSummary["ci"], bot = false): PullRequestSummary {
  return { repo, number, title: `PR ${number}`, url: `https://github.com/${repo}/pull/${number}`, draft: false, bot, ci, createdAt: hoursAgo(2) };
}
