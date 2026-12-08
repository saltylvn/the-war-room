// GitHubAdapter: the War Room's only door to GitHub (ports and adapters).
// Server-only: the read-only token never reaches the browser and is never logged.
import "server-only";
import type { z } from "zod";
import { WATCHED_REPOS } from "@/src/config/repos";
import { combinedStatus, graphqlErrors, mergedPage, pullRequests, searchCount, workflowRuns, type CommitStatus, type RunState, type WorkflowRun } from "./schema";

const API = "https://api.github.com";
const TIMEOUT_MS = 10_000;
const BOTS = new Set(["dependabot[bot]", "renovate[bot]"]);

export type CiState = "pass" | "FAIL" | "pending" | "none";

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

export type RepoPullRequests =
  | { repo: string; status: "ok"; pullRequests: PullRequestSummary[] }
  | { repo: string; status: "unavailable"; reason: string };

/** Merged PRs across watched repos. Never a partial sum: if any repo can't be read, the failed repos are named instead. */
export type MergedCount = { status: "ok"; total: number } | { status: "partial"; failed: string[] };

/** One merged PR, as the Payoff panel needs it. */
export interface MergedPr {
  repo: string;
  number: number;
  title: string;
  /** Head branch name: Factory PRs are saltylvn/ops-N-…. */
  branch: string;
  createdAt: string;
  mergedAt: string;
  /** Additions + deletions. */
  changedLines: number;
  /** Paths touched (first 100). */
  files: string[];
}

/** Merged PR history across watched repos; repos that can't be read are named, not hidden. */
export interface MergedHistory {
  prs: MergedPr[];
  unreadable: string[];
}

export type GitHubErrorKind = "auth" | "rate_limit" | "network" | "invalid_response" | "api";

export class GitHubError extends Error {
  readonly kind: GitHubErrorKind;

  constructor(kind: GitHubErrorKind, message: string, cause?: string) {
    super(`GitHub ${kind}: ${message}`, cause ? { cause } : undefined);
    this.name = "GitHubError";
    this.kind = kind;
  }
}

/** A repo that can't be read (missing, or the token lacks access): reported, not dropped. */
class RepoUnavailable extends Error {}

/** At most the last 300 merged PRs per repo, 100 per page (about 1 GraphQL point a page).
 * GraphQL can't order by merge time, so this is the 300 most recently *opened* merged PRs: the
 * same set for the panel's 6-week window unless a PR stayed open for months. */
const HISTORY_PAGES = 3;
type MergedPage = z.infer<typeof mergedPage>["data"]["repository"]["pullRequests"];
const HISTORY_QUERY = /* GraphQL */ `
  query WarRoomMergedHistory($owner: String!, $name: String!, $after: String) {
    repository(owner: $owner, name: $name) {
      pullRequests(states: MERGED, first: 100, after: $after, orderBy: { field: CREATED_AT, direction: DESC }) {
        pageInfo { hasNextPage endCursor }
        nodes {
          number title headRefName createdAt mergedAt additions deletions
          files(first: 100) { nodes { path } }
        }
      }
    }
  }
`;

const FAILED = /^(failure|timed_out|cancelled|action_required|startup_failure|stale)$/;

/** CI rollup, same rules as the Factory's sitrep-github.sh: any failure → FAIL; else anything unfinished → pending; else pass; nothing → none. */
/** Newest run of each workflow, so a passing re-run replaces the failure it fixed. */
export function latestPerWorkflow(runs: WorkflowRun[]): WorkflowRun[] {
  const latest = new Map<number, WorkflowRun>();
  for (const r of runs) {
    const seen = latest.get(r.workflow_id);
    if (!seen || r.created_at > seen.created_at) latest.set(r.workflow_id, r);
  }
  return [...latest.values()];
}

export function ciState(runs: RunState[], statuses: CommitStatus[]): CiState {
  const states = [
    ...runs.map((r): CiState => {
      if (r.conclusion && FAILED.test(r.conclusion)) return "FAIL";
      if (r.status !== "completed" || r.conclusion === null) return "pending";
      return "pass";
    }),
    ...statuses.map((s): CiState => (s.state === "error" || s.state === "failure" ? "FAIL" : s.state === "pending" ? "pending" : "pass")),
  ];
  if (states.length === 0) return "none";
  if (states.includes("FAIL")) return "FAIL";
  return states.includes("pending") ? "pending" : "pass";
}

export interface GitHubAdapterOptions {
  /** Defaults to GITHUB_TOKEN. */
  token?: string;
  /** Defaults to the Factory's watched repos. */
  repos?: readonly string[];
  /** Injected in tests. */
  fetch?: typeof fetch;
}

export class GitHubAdapter {
  readonly #token: string;
  readonly #repos: readonly string[];
  readonly #fetch: typeof fetch;

  constructor(options: GitHubAdapterOptions = {}) {
    const token = options.token ?? process.env.GITHUB_TOKEN ?? "";
    if (!token) throw new GitHubError("auth", "GITHUB_TOKEN is not set");
    this.#token = token;
    this.#repos = options.repos ?? WATCHED_REPOS;
    this.#fetch = options.fetch ?? fetch;
  }

  /** Open PRs with CI state for every watched repo, in config order. Auth, rate-limit and network errors fail the whole call. */
  async getOpenPullRequests(): Promise<RepoPullRequests[]> {
    return Promise.all(this.#repos.map((repo) => this.#repo(repo)));
  }

  /** Merged PRs across watched repos: one search per repo. A repo that is unreadable or answers oddly is named, not counted.
   *  Repos in `skip` (projects on hold) are neither asked nor counted. */
  async getMergedCount(skip: readonly string[] = []): Promise<MergedCount> {
    const repos = this.#repos.filter((r) => !skip.includes(r));
    const counts = await Promise.all(
      repos.map(async (repo) => {
        try {
          return (await this.#get(`/search/issues?q=repo:${repo}+is:pr+is:merged&per_page=1`, searchCount)).total_count;
        } catch (e) {
          const perRepo = e instanceof RepoUnavailable || (e instanceof GitHubError && (e.kind === "invalid_response" || e.kind === "api"));
          if (perRepo) return null;
          throw e;
        }
      }),
    );
    const failed = repos.filter((_, i) => counts[i] === null);
    if (failed.length > 0) return { status: "partial", failed };
    return { status: "ok", total: counts.reduce<number>((n, c) => n + (c ?? 0), 0) };
  }

  /** The last (up to) 300 merged PRs of each watched repo, paged. Auth, rate-limit and network errors fail the whole call. */
  async getMergedHistory(): Promise<MergedHistory> {
    const perRepo = await Promise.all(
      this.#repos.map(async (repo) => {
        try {
          return await this.#history(repo);
        } catch (e) {
          if (e instanceof RepoUnavailable || (e instanceof GitHubError && (e.kind === "invalid_response" || e.kind === "api"))) return null;
          throw e;
        }
      }),
    );
    const unreadable = this.#repos.filter((_, i) => perRepo[i] === null);
    // Nothing readable is an outage, not an empty history: the panel must say GitHub is unavailable.
    if (this.#repos.length > 0 && unreadable.length === this.#repos.length) throw new GitHubError("api", "no watched repo could be read");
    return { prs: perRepo.flatMap((prs) => prs ?? []), unreadable };
  }

  async #history(repo: string): Promise<MergedPr[]> {
    const [owner, name] = repo.split("/");
    const prs: MergedPr[] = [];
    let after: string | null = null;
    for (let i = 0; i < HISTORY_PAGES; i++) {
      const page: MergedPage = (await this.#graphql({ owner, name, after })).data.repository.pullRequests;
      for (const n of page.nodes) {
        prs.push({
          repo,
          number: n.number,
          title: n.title,
          branch: n.headRefName,
          createdAt: n.createdAt,
          mergedAt: n.mergedAt,
          changedLines: n.additions + n.deletions,
          files: n.files?.nodes.map((f) => f.path) ?? [],
        });
      }
      if (!page.pageInfo.hasNextPage || !page.pageInfo.endCursor) break;
      after = page.pageInfo.endCursor;
    }
    return prs;
  }

  async #graphql(variables: Record<string, unknown>): Promise<z.infer<typeof mergedPage>> {
    const body = await this.#send("/graphql", { method: "POST", body: JSON.stringify({ query: HISTORY_QUERY, variables }) });
    const errors = graphqlErrors.safeParse(body);
    if (errors.success) {
      const types = errors.data.errors.map((e) => e.type ?? "UNKNOWN");
      if (types.includes("RATE_LIMITED")) throw new GitHubError("rate_limit", "GitHub rate limit reached");
      if (types.some((t) => t === "NOT_FOUND" || t === "FORBIDDEN")) throw new RepoUnavailable(types.join(", "));
      throw new GitHubError("api", `GraphQL error: ${types.join(", ")}`);
    }
    return this.#parse("/graphql", body, mergedPage);
  }

  async #repo(repo: string): Promise<RepoPullRequests> {
    try {
      const prs = await this.#get(`/repos/${repo}/pulls?state=open&per_page=50`, pullRequests);
      const pullRequestsWithCi = await Promise.all(
        prs.map(async (pr): Promise<PullRequestSummary> => {
          return {
            repo,
            number: pr.number,
            title: pr.title,
            url: pr.html_url,
            draft: pr.draft,
            bot: pr.user ? pr.user.type === "Bot" || BOTS.has(pr.user.login) : false,
            ci: await this.#ci(repo, pr.head.sha),
            createdAt: pr.created_at,
          };
        }),
      );
      return { repo, status: "ok", pullRequests: pullRequestsWithCi };
    } catch (e) {
      if (e instanceof RepoUnavailable) return { repo, status: "unavailable", reason: e.message };
      throw e;
    }
  }

  /** CI for one commit. Each source the token can't read (403/404) counts as empty, not an unavailable repo. */
  async #ci(repo: string, sha: string): Promise<CiState> {
    const [runs, statuses] = await Promise.all([
      this.#readable(async () => (await this.#get(`/repos/${repo}/actions/runs?head_sha=${sha}&per_page=100`, workflowRuns)).workflow_runs),
      this.#readable(async () => (await this.#get(`/repos/${repo}/commits/${sha}/status`, combinedStatus)).statuses),
    ]);
    return ciState(latestPerWorkflow(runs), statuses);
  }

  async #readable<T>(read: () => Promise<T[]>): Promise<T[]> {
    try {
      return await read();
    } catch (e) {
      if (e instanceof RepoUnavailable) return [];
      throw e;
    }
  }

  async #get<S extends z.ZodType>(path: string, schema: S): Promise<z.infer<S>> {
    return this.#parse(path, await this.#send(path), schema);
  }

  /** One request: maps HTTP failures to typed errors and returns the JSON body, unvalidated. */
  async #send(path: string, init: { method?: string; body?: string } = {}): Promise<unknown> {
    let res: Response;
    try {
      res = await this.#fetch(`${API}${path}`, {
        ...init,
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${this.#token}`,
          "x-github-api-version": "2022-11-28",
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (e) {
      throw new GitHubError("network", "request to GitHub failed", this.#redact(e instanceof Error ? e.message : String(e)));
    }

    if (res.status === 401) throw new GitHubError("auth", "GitHub rejected the token (HTTP 401)");
    if (res.status === 429 || (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0")) {
      throw new GitHubError("rate_limit", "GitHub rate limit reached");
    }
    if (res.status === 403 || res.status === 404) throw new RepoUnavailable(`HTTP ${res.status}`);
    if (!res.ok) throw new GitHubError("api", `HTTP ${res.status} for ${path}`);

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new GitHubError("invalid_response", `response was not JSON for ${path}`);
    }
    return body;
  }

  #parse<S extends z.ZodType>(path: string, body: unknown, schema: S): z.infer<S> {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      const where = parsed.error.issues.slice(0, 3).map((i) => i.path.join(".") || "(root)").join(", ");
      throw new GitHubError("invalid_response", `unexpected shape for ${path} at ${where}`);
    }
    return parsed.data;
  }

  /** Belt and braces: the token must never appear in an error. */
  #redact(text: string): string {
    return text.split(this.#token).join("[redacted]");
  }
}
