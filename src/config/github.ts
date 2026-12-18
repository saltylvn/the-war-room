// Static facts about the Factory's work queue on GitHub (the queue repo's issues, the Sentinel
// reviewer's login, the settings file). Constants only: the one credential, GITHUB_TOKEN, is read
// by the GitHub adapter, never here.

/** The queue repo: the Factory's own, where every ticket is an issue (mirrors ~/Builder/ops/projects.tsv). */
export const QUEUE_REPO = { owner: "saltylvn", name: "the-factory", full: "saltylvn/the-factory" } as const;

/** The log issues in the queue repo, by number (numbers never change; titles do). */
export const QUEUE_ISSUES = {
  /** One "[Overwatch] Dispatch run <line>" comment per dispatch run. */
  dispatchLog: 188,
  /** Decisions; also carries the kill-switch mirror lines ("[Commander] Kill switch on/off"). */
  decisionLog: 189,
  /** Eval results. */
  evalLog: 190,
} as const;

/**
 * The GitHub login of the Dispatcher App, the only writer of the work queue: it posts the dispatch-log
 * comments and the kill-switch mirror lines. A log comment counts only when its author is exactly this.
 */
export const DISPATCHER_LOGIN = "factory-dispatcher-agent[bot]";

/** The GitHub login Sentinel's reviews post under; a review only counts as verified when it is this one. */
export const SENTINEL_LOGIN = "factory-sentinel-agent[bot]";

/** The Factory settings doc, relative to the queue repo's root. */
export const SETTINGS_PATH = "ops/factory-settings.md";

/** The Factory config files the Guardrails panel reads, relative to the queue repo's root. */
export const CONFIG_PATHS = {
  dispatchEnv: "ops/dispatch.env",
  factoryJson: "ops/factory.json",
  sprintEnv: "ops/sprint.env",
  riskyPaths: "ops/risky-paths.txt",
} as const;

/** A file's page on the queue repo's main branch, from a fixed repo-relative path (never from fetched text). */
export const queueFileUrl = (path: string): string => `https://github.com/${QUEUE_REPO.full}/blob/main/${path}`;

/** The queue's issue list on GitHub. */
export const QUEUE_ISSUES_URL = `https://github.com/${QUEUE_REPO.full}/issues`;

/** Where the settings file is changed (through a pull request): its page on the queue repo's main branch. */
export const SETTINGS_URL = `https://github.com/${QUEUE_REPO.full}/blob/main/${SETTINGS_PATH}`;

/**
 * A ticket's GitHub page from its `GH-<n>` id, or null when the id is not exactly that. Built from the
 * number alone (never from comment or ticket text), so it can only ever point at the queue repo's issues.
 */
export function ticketUrl(id: string): string | null {
  const m = /^GH-([1-9][0-9]{0,8})$/.exec(id);
  return m ? `${QUEUE_ISSUES_URL}/${m[1]}` : null;
}

/** A link is only ever built from GitHub API url fields that start with this. */
export const ALLOWED_LINK_PREFIX = "https://github.com/saltylvn/";

/** Done tickets stay on the board this many days after they close. */
export const DONE_WINDOW_DAYS = 7;

/** How the agents sign a comment's first line (agent-comms protocol). A signature is a claim, not proof. */
export const SIGNER_TAGS = ["[Breacher]", "[Sentinel]", "[Recon]", "[Planner]", "[Overwatch]"] as const;
