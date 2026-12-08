// SettingsAdapter: the War Room's only write to Linear. It writes the "Factory settings" doc and nothing else,
// then adds an audit comment on the Factory project. Server-only.
// Keys: reads use LINEAR_API_KEY (read-only); writes use LINEAR_SETTINGS_KEY. Neither is ever logged or echoed.
// Without LINEAR_SETTINGS_KEY the adapter is read-only: save() refuses before any request.
import "server-only";
import { z } from "zod";
import {
  auditComment,
  breacherBuildsOn,
  factorySettings,
  lockViolations,
  parseSettingsDoc,
  replaceSettingsBlock,
  settingsInput,
  type FactorySettings,
  type ParsedSettings,
} from "@/src/domain/settings";
import { WATCHED_REPOS } from "@/src/config/repos";
import { linearRequest, validated } from "./graphql";
import { LinearError } from "./linear-adapter";

/** "Factory settings" doc and the Factory project (IDs never change; names and slugs can). */
const SETTINGS_DOC = "43253051-477c-48f5-a9be-48c6067c2ba0";
const FACTORY_PROJECT = "22231638-74ad-4d69-8769-1c67582a0029";
/** The dispatch log issue (DISPATCH_LOG_ISSUE in ops/dispatch.env). */
const DISPATCH_LOG = "OPS-93";

const DOC_QUERY = /* GraphQL */ `query FactorySettingsDoc($id: String!) { document(id: $id) { id content } }`;
const RUNS_QUERY = /* GraphQL */ `
  query DispatchRuns($issue: String!, $since: DateTimeOrDuration!) {
    issue(id: $issue) { comments(first: 250, filter: { createdAt: { gte: $since } }) { nodes { body } } }
  }
`;
const UPDATE_DOC = /* GraphQL */ `mutation SaveFactorySettings($id: String!, $content: String!) { documentUpdate(id: $id, input: { content: $content }) { success } }`;
const AUDIT = /* GraphQL */ `mutation AuditFactorySettings($projectId: String!, $body: String!) { commentCreate(input: { projectId: $projectId, body: $body }) { success } }`;

const docResponse = z.object({ data: z.object({ document: z.object({ id: z.string(), content: z.string() }) }) });
const runsResponse = z.object({
  data: z.object({ issue: z.object({ comments: z.object({ nodes: z.array(z.object({ body: z.string() })) }) }) }),
});
const success = (op: "documentUpdate" | "commentCreate") => z.object({ data: z.object({ [op]: z.object({ success: z.literal(true) }) }) });

export type SettingsErrorKind = "read_only" | "invalid_input" | "locked" | "no_block" | "audit_failed" | "invalid_day";

export class SettingsError extends Error {
  readonly kind: SettingsErrorKind;
  constructor(kind: SettingsErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "SettingsError";
    this.kind = kind;
  }
}

export interface SettingsAdapterOptions {
  /** Defaults to LINEAR_API_KEY. */
  readKey?: string;
  /** Defaults to LINEAR_SETTINGS_KEY; empty means read-only. */
  writeKey?: string;
  /** Defaults to FACTORY_FIRST !== "0" (on unless turned off, as in settings.sh). */
  factoryFirst?: boolean;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

export class SettingsAdapter {
  readonly #readKey: string;
  readonly #writeKey: string;
  readonly #factoryFirst: boolean;
  readonly #fetch: typeof fetch;

  constructor(options: SettingsAdapterOptions = {}) {
    this.#readKey = options.readKey ?? process.env.LINEAR_API_KEY ?? "";
    if (!this.#readKey) throw new LinearError("auth", "LINEAR_API_KEY is not set");
    this.#writeKey = options.writeKey ?? process.env.LINEAR_SETTINGS_KEY ?? "";
    this.#factoryFirst = options.factoryFirst ?? process.env.FACTORY_FIRST !== "0";
    this.#fetch = options.fetch ?? fetch;
  }

  /** False when LINEAR_SETTINGS_KEY is missing: the Setup panel shows "write key not set". */
  get canWrite(): boolean {
    return this.#writeKey !== "";
  }

  get factoryFirst(): boolean {
    return this.#factoryFirst;
  }

  /** The doc's settings, or the reason they can't be read (the Factory then runs Guarded). */
  async read(): Promise<ParsedSettings> {
    return parseSettingsDoc(await this.#content());
  }

  /** Breacher items in the dispatch runs dated `day` (YYYY-MM-DD, the Mac's local date in each run line). */
  async breacherBuildsOn(day: string): Promise<number> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) {
      throw new SettingsError("invalid_day", "day must be YYYY-MM-DD");
    }
    // A day back covers any local offset; breacherBuildsOn then matches the run line's own date.
    const since = new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString();
    const body = await this.#request(this.#readKey, RUNS_QUERY, { issue: DISPATCH_LOG, since });
    return breacherBuildsOn(day, validated(runsResponse, body).data.issue.comments.nodes.map((c) => c.body));
  }

  /**
   * Validates `input` (watched repos only), checks the locks, merges it over the doc's repos, swaps the json block,
   * then adds the audit comment.
   * Every failure throws (SettingsError or LinearError); the caller shows it inline.
   */
  async save(input: unknown, now: Date): Promise<FactorySettings> {
    if (!this.canWrite) throw new SettingsError("read_only", "Write key not set (LINEAR_SETTINGS_KEY): settings are read-only.");
    const parsed = settingsInput.safeParse(input);
    if (!parsed.success) {
      throw new SettingsError("invalid_input", `Invalid settings at ${parsed.error.issues[0]?.path.join(".") || "(root)"}`);
    }
    const unknown = Object.keys(parsed.data.repos).filter((r) => !WATCHED_REPOS.includes(r));
    if (unknown.length) throw new SettingsError("invalid_input", `Unknown repo: ${unknown.sort().join(", ")}`);
    const violations = lockViolations(parsed.data.repos, { factoryFirst: this.#factoryFirst });
    if (violations.length) throw new SettingsError("locked", violations.join("; "));

    // The input is merged over the doc's repos: a repo the client leaves out keeps its setting.
    const doc = await this.#content();
    const current = parseSettingsDoc(doc);
    if (!current.ok) throw new SettingsError("no_block", `Can't save: ${current.reason}. Fix the doc in Linear.`);
    const merged = { mode: parsed.data.mode, repos: { ...current.settings.repos, ...parsed.data.repos } };
    const next = factorySettings.parse({ version: 1, ...merged, updatedAt: now.toISOString() });
    const content = replaceSettingsBlock(doc, next);

    validated(success("documentUpdate"), await this.#request(this.#writeKey, UPDATE_DOC, { id: SETTINGS_DOC, content }));
    try {
      validated(success("commentCreate"), await this.#request(this.#writeKey, AUDIT, { projectId: FACTORY_PROJECT, body: auditComment(merged) }));
    } catch (e) {
      throw new SettingsError("audit_failed", "Settings saved, but the audit comment on the Factory project failed.", { cause: e });
    }
    return next;
  }

  async #content(): Promise<string> {
    const body = await this.#request(this.#readKey, DOC_QUERY, { id: SETTINGS_DOC });
    return validated(docResponse, body).data.document.content;
  }

  #request(key: string, query: string, variables: Record<string, unknown>): Promise<unknown> {
    return linearRequest(this.#fetch, key, query, variables, [this.#readKey, this.#writeKey]);
  }
}
