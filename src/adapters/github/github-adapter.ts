// GitHubAdapter: the War Room's only door to GitHub (ports and adapters).
// Server-only: the read-only token never reaches the browser and is never logged.
import "server-only";
import type { z } from "zod";
import { WATCHED_REPOS } from "@/src/config/repos";
import { checkRuns, combinedStatus, pullRequests, type CheckRun, type CommitStatus } from "./schema";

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
}

export type RepoPullRequests =
  | { repo: string; status: "ok"; pullRequests: PullRequestSummary[] }
  | { repo: string; status: "unavailable"; reason: string };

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

const FAILED = /^(failure|timed_out|cancelled|action_required|startup_failure|stale)$/;

/** CI rollup, same rules as the Factory's sitrep-github.sh: any failure → FAIL; else anything unfinished → pending; else pass; nothing → none. */
export function ciState(runs: CheckRun[], statuses: CommitStatus[]): CiState {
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

  async #repo(repo: string): Promise<RepoPullRequests> {
    try {
      const prs = await this.#get(`/repos/${repo}/pulls?state=open&per_page=50`, pullRequests);
      const pullRequestsWithCi = await Promise.all(
        prs.map(async (pr): Promise<PullRequestSummary> => {
          const [runs, status] = await Promise.all([
            this.#get(`/repos/${repo}/commits/${pr.head.sha}/check-runs?per_page=100`, checkRuns),
            this.#get(`/repos/${repo}/commits/${pr.head.sha}/status`, combinedStatus),
          ]);
          return {
            repo,
            number: pr.number,
            title: pr.title,
            url: pr.html_url,
            draft: pr.draft,
            bot: pr.user ? pr.user.type === "Bot" || BOTS.has(pr.user.login) : false,
            ci: ciState(runs.check_runs, status.statuses),
          };
        }),
      );
      return { repo, status: "ok", pullRequests: pullRequestsWithCi };
    } catch (e) {
      if (e instanceof RepoUnavailable) return { repo, status: "unavailable", reason: e.message };
      throw e;
    }
  }

  async #get<S extends z.ZodType>(path: string, schema: S): Promise<z.infer<S>> {
    let res: Response;
    try {
      res = await this.#fetch(`${API}${path}`, {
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
