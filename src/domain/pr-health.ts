// PR health across watched repos: failing first, bots grouped, totals. Pure: no I/O.
import type { CiState, PullRequestSummary, RepoPullRequests } from "@/src/adapters/github/github-adapter";

const CI_ORDER: Record<CiState, number> = { FAIL: 0, pending: 1, none: 2, pass: 3 };

export interface PrHealth {
  /** Human-opened PRs, failing CI first. */
  pullRequests: PullRequestSummary[];
  /** Dependabot/Renovate PRs, grouped apart, same order. */
  bots: PullRequestSummary[];
  /** Repos the token couldn't read: reported, not hidden. */
  unavailable: { repo: string; reason: string }[];
  totals: { open: number; failing: number; pending: number; bots: number };
}

const byCi = (a: PullRequestSummary, b: PullRequestSummary) =>
  CI_ORDER[a.ci] - CI_ORDER[b.ci] || a.repo.localeCompare(b.repo) || a.number - b.number;

export function prHealth(repos: RepoPullRequests[]): PrHealth {
  const all = repos.flatMap((r) => (r.status === "ok" ? r.pullRequests : []));
  return {
    pullRequests: all.filter((p) => !p.bot).sort(byCi),
    bots: all.filter((p) => p.bot).sort(byCi),
    unavailable: repos.flatMap((r) => (r.status === "unavailable" ? [{ repo: r.repo, reason: r.reason }] : [])),
    totals: {
      open: all.length,
      failing: all.filter((p) => p.ci === "FAIL").length,
      pending: all.filter((p) => p.ci === "pending").length,
      bots: all.filter((p) => p.bot).length,
    },
  };
}
