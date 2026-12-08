// LinearAdapter: the War Room's only door to Linear (ports and adapters).
// Server-only: the read-only key never reaches the browser and is never logged.
import "server-only";
import { type FactorySettings, parseFactorySettings } from "./factory-settings";
import { dashboardResponse, documentResponse, errorResponse } from "./schema";

const ENDPOINT = "https://api.linear.app/graphql";
/** The Linear team's ID. Never its key: the key was renamed (SAL → SLTY → OPS), the ID never changes. */
const TEAM = "1efec575-6135-407b-8d49-464ddfd09230";
const COMMENTS = 20;
const EXCERPT_MAX = 200;
const TIMEOUT_MS = 10_000;
/** Linear's Agent label group (Overwatch, Planner, Breacher, Sentinel, Recon). */
const AGENT_GROUP = "Agent";
/** The "Factory settings" doc (Factory project): its ID, which survives title and slug changes. */
const SETTINGS_DOC = "43253051-477c-48f5-a9be-48c6067c2ba0";

const SETTINGS_QUERY = /* GraphQL */ `
  query FactorySettings($id: String!) {
    document(id: $id) { content }
  }
`;

const QUERY = /* GraphQL */ `
  query WarRoomDashboard($team: ID!, $comments: Int!) {
    issues(first: 250, orderBy: updatedAt, filter: { team: { id: { eq: $team } } }) {
      pageInfo { hasNextPage }
      nodes {
        identifier title url updatedAt startedAt
        state { name type }
        project { name url }
        assignee { name }
        labels { nodes { name parent { name } } }
      }
    }
    comments(first: $comments, orderBy: createdAt, filter: { issue: { team: { id: { eq: $team } } } }) {
      nodes { body createdAt user { name } issue { identifier } }
    }
  }
`;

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

export interface ActivityItem {
  issue: string | null;
  /** Comment author; "Integration" when Linear has no user (bots, GitHub sync). */
  author: string;
  excerpt: string;
  createdAt: string;
}

export interface LinearDashboard {
  missions: Mission[];
  activity: ActivityItem[];
  /** True when Linear has more missions than one page: shown, not hidden. */
  truncated: boolean;
}

export type LinearErrorKind = "auth" | "rate_limit" | "network" | "invalid_response" | "api";

export class LinearError extends Error {
  readonly kind: LinearErrorKind;
  readonly retryAfterSeconds?: number;

  constructor(kind: LinearErrorKind, message: string, opts: { cause?: string; retryAfterSeconds?: number } = {}) {
    super(`Linear ${kind}: ${message}`, opts.cause ? { cause: opts.cause } : undefined);
    this.name = "LinearError";
    this.kind = kind;
    if (opts.retryAfterSeconds !== undefined) this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}

export interface LinearAdapterOptions {
  /** Defaults to LINEAR_API_KEY. */
  apiKey?: string;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

export class LinearAdapter {
  readonly #apiKey: string;
  readonly #fetch: typeof fetch;

  constructor(options: LinearAdapterOptions = {}) {
    const apiKey = options.apiKey ?? process.env.LINEAR_API_KEY ?? "";
    if (!apiKey) throw new LinearError("auth", "LINEAR_API_KEY is not set");
    this.#apiKey = apiKey;
    this.#fetch = options.fetch ?? fetch;
  }

  async getDashboard(): Promise<LinearDashboard> {
    const body = await this.#post(QUERY, { team: TEAM, comments: COMMENTS });
    const parsed = dashboardResponse.safeParse(body);
    if (!parsed.success) {
      // Report where the shape broke, not the values (they could hold private text).
      const where = parsed.error.issues.slice(0, 3).map((i) => i.path.join(".") || "(root)").join(", ");
      throw new LinearError("invalid_response", `unexpected response shape at ${where}`);
    }
    const { issues, comments } = parsed.data.data;

    return {
      truncated: issues.pageInfo.hasNextPage,
      missions: issues.nodes.map((n) => ({
        id: n.identifier,
        title: n.title,
        state: n.state,
        project: n.project?.name ?? null,
        projectUrl: n.project?.url ?? null,
        labels: n.labels.nodes.map((l) => l.name),
        agent: n.labels.nodes.find((l) => l.parent?.name === AGENT_GROUP)?.name ?? null,
        assignee: n.assignee?.name ?? null,
        updatedAt: n.updatedAt,
        startedAt: n.startedAt,
        url: n.url,
      })),
      activity: comments.nodes
        .map((c) => ({
          issue: c.issue?.identifier ?? null,
          author: c.user?.name ?? "Integration",
          excerpt: excerpt(c.body),
          createdAt: c.createdAt,
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  }

  /** The Factory settings doc, parsed (read-only). Unreadable or malformed → LinearError, never a guess. */
  async getFactorySettings(): Promise<FactorySettings> {
    const parsed = documentResponse.safeParse(await this.#post(SETTINGS_QUERY, { id: SETTINGS_DOC }));
    if (!parsed.success) throw new LinearError("invalid_response", "unexpected settings document shape");
    const settings = parseFactorySettings(parsed.data.data.document.content ?? "");
    if (!settings.ok) throw new LinearError("invalid_response", `Factory settings: ${settings.reason}`);
    return settings.settings;
  }

  async #post(query: string, variables: Record<string, unknown>): Promise<unknown> {
    let res: Response;
    try {
      res = await this.#fetch(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: this.#apiKey },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (e) {
      throw new LinearError("network", "request to Linear failed", { cause: this.#redact(errorText(e)) });
    }

    if (res.status === 401 || res.status === 403) throw new LinearError("auth", `Linear rejected the key (HTTP ${res.status})`);
    if (res.status === 429) throw rateLimited(res);

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new LinearError("invalid_response", `response was not JSON (HTTP ${res.status})`);
    }

    const errors = errorResponse.safeParse(body);
    if (errors.success) {
      const codes = errors.data.errors.map((e) => e.extensions?.code ?? "UNKNOWN");
      if (codes.includes("RATELIMITED")) throw rateLimited(res);
      if (codes.includes("AUTHENTICATION_ERROR")) throw new LinearError("auth", "Linear rejected the key");
      const first = this.#redact(errors.data.errors[0]?.message ?? "no message");
      throw new LinearError("api", `${codes.join(", ")}: ${first}`);
    }
    if (!res.ok) throw new LinearError("api", `HTTP ${res.status}`);
    return body;
  }

  /** Belt and braces: the key must never appear in an error, even if a server echoes it. */
  #redact(text: string): string {
    return text.split(this.#apiKey).join("[redacted]");
  }
}

function rateLimited(res: Response): LinearError {
  const seconds = Number(res.headers.get("retry-after"));
  return new LinearError("rate_limit", "Linear rate limit reached", {
    ...(Number.isFinite(seconds) && seconds > 0 ? { retryAfterSeconds: seconds } : {}),
  });
}

function excerpt(body: string): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length <= EXCERPT_MAX ? flat : `${flat.slice(0, EXCERPT_MAX - 1)}…`;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
