// Test builders for domain tests (not shipped to the page).
import type { ActivityItem, Mission } from "@/src/adapters/linear/linear-adapter";
import type { PullRequestSummary } from "@/src/adapters/github/github-adapter";

export const NOW = new Date("2026-12-05T12:00:00.000Z");
export const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

export function mission(id: string, state: [name: string, type: string], over: Partial<Mission> = {}): Mission {
  return {
    id,
    title: `Mission ${id}`,
    state: { name: state[0], type: state[1] },
    project: "War Room",
    projectUrl: "https://linear.app/saltylvn/project/war-room",
    labels: [],
    agent: null,
    assignee: null,
    updatedAt: hoursAgo(1),
    startedAt: null,
    url: `https://linear.app/saltylvn/issue/${id}`,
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

export function pr(repo: string, number: number, ci: PullRequestSummary["ci"], bot = false): PullRequestSummary {
  return { repo, number, title: `PR ${number}`, url: `https://github.com/${repo}/pull/${number}`, draft: false, bot, ci, createdAt: hoursAgo(2) };
}
