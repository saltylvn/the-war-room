// The War Room's model: the plain types the adapters return and the domain and components consume.
// They live in the domain so dependencies point inward: adapters map their Zod-parsed responses
// onto these types (and re-export them for the loader); the domain never imports an adapter.

/** A Linear ticket in the OPS team. */
export interface Mission {
  id: string;
  title: string;
  state: { name: string; type: string };
  project: string | null;
  /** The project's Linear page, when the ticket has a project. */
  projectUrl: string | null;
  labels: string[];
  /** The Agent-group label (e.g. "Breacher"), if any. */
  agent: string | null;
  assignee: string | null;
  updatedAt: string;
  /** When work started (Linear moves it on entering a started state); null if never. */
  startedAt: string | null;
  url: string;
}

/** A recent Linear comment on an OPS ticket. */
export interface ActivityItem {
  issue: string | null;
  /** Comment author; "Integration" when Linear has no user (bots, GitHub sync). */
  author: string;
  excerpt: string;
  createdAt: string;
}

/** A pull request's CI result, from its latest workflow runs and commit statuses. */
export type CiState = "pass" | "FAIL" | "pending" | "none";

/** An open pull request in a watched repo. */
export interface PullRequestSummary {
  repo: string;
  number: number;
  title: string;
  url: string;
  draft: boolean;
  /** Opened by Dependabot, Renovate or another bot account. */
  bot: boolean;
  ci: CiState;
  /** When the PR was opened (ISO), for its age. */
  createdAt: string;
}

/** One watched repo's open pull requests, or why they can't be read. */
export type RepoPullRequests =
  | { repo: string; status: "ok"; pullRequests: PullRequestSummary[] }
  | { repo: string; status: "unavailable"; reason: string };
