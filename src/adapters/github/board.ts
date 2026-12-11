// GitHub board adapter: the queue repo's issues as the War Room's TicketBoard (read-only).
// One anti-corruption layer: GitHub labels, comments and PR reviews go in, the plain `Mission` and
// `ActivityItem` types come out, so the pages and the domain do not know the tracker changed.
//
//   WarRoomBoard    open issues (100 a page, at most 3 pages) + closed issues in the Done window (50)
//   WarRoomReviews  open PRs with their latest reviews, for Sentinel's review rounds
//
// A normal load is those two GraphQL calls through GitHubHttp (typed errors pass through unchanged).
// Everything typed by a person is untrusted: parsed by a strict schema, cleaned and capped, and an
// unsigned comment's text never leaves this file. A link only ever comes from an API `url` field.
import "server-only";
import { DONE_WINDOW_DAYS, QUEUE_ISSUES, QUEUE_REPO, SENTINEL_LOGIN } from "@/src/config/github";
import { repoOf } from "@/src/config/projects";
import type { ActivityItem, Mission, TicketBoard } from "@/src/domain/model";
import { safeText } from "@/src/domain/safe-text";
import { boardData, reviewsData, type BoardData, type ParsedIssue, type ReviewsData } from "./board.schema";
import { holdReasonOf, newestSigner, reduceComment, type ReducedComment } from "./comments";
import { GitHubHttp, GitHubHttpError } from "./http";

const DAY_MS = 86_400_000;
const OPEN_PAGE = 100;
/** Pages of open issues read before the board is flagged truncated: 300 tickets. */
export const MAX_OPEN_PAGES = 3;
const CLOSED_PAGE = 50;
const REVIEW_PRS = 50;

// Labels are read for classification; comments and timeline events are the newest 20 of each.
// `closed` is asked for on the first page only (`$withClosed`): later pages are open issues alone.
// Cost today: about 5 GraphQL points for the board and 1 for the reviews.
const BOARD_QUERY = /* GraphQL */ `
  query WarRoomBoard($owner: String!, $name: String!, $after: String, $since: DateTime!, $withClosed: Boolean!) {
    repository(owner: $owner, name: $name) {
      open: issues(states: OPEN, first: ${OPEN_PAGE}, after: $after, orderBy: { field: CREATED_AT, direction: ASC }) {
        pageInfo { hasNextPage endCursor }
        nodes { ...TicketFields }
      }
      closed: issues(states: CLOSED, first: ${CLOSED_PAGE}, orderBy: { field: UPDATED_AT, direction: DESC }, filterBy: { since: $since }) @include(if: $withClosed) {
        pageInfo { hasNextPage }
        nodes { ...TicketFields }
      }
    }
  }

  fragment TicketFields on Issue {
    number
    title
    url
    updatedAt
    closedAt
    stateReason
    labels(first: 20) { pageInfo { hasNextPage } nodes { name } }
    comments(last: 20) { nodes { body createdAt url author { login } } }
    timelineItems(last: 20, itemTypes: [LABELED_EVENT]) {
      nodes { ... on LabeledEvent { createdAt label { name } } }
    }
  }
`;

const REVIEWS_QUERY = /* GraphQL */ `
  query WarRoomReviews($search: String!) {
    search(type: ISSUE, query: $search, first: ${REVIEW_PRS}) {
      issueCount
      nodes {
        __typename
        ... on PullRequest {
          number
          body
          reviews(last: 10) {
            nodes { author { __typename login } body submittedAt url }
          }
        }
      }
    }
  }
`;

// ---------------------------------------------------------------- the mapping rules

interface StateName {
  name: string;
  type: string;
}
/** The queue's state labels and the state each stands for (the same shape the earlier tracker's states had). */
const STATE_LABELS: ReadonlyMap<string, StateName> = new Map([
  ["state:backlog", { name: "Backlog", type: "backlog" }],
  ["state:todo", { name: "Todo", type: "unstarted" }],
  ["state:in-progress", { name: "In Progress", type: "started" }],
  ["state:in-review", { name: "In Review", type: "started" }],
  ["state:needs-commander", { name: "Needs Commander", type: "started" }],
]);
const DONE: StateName = { name: "Done", type: "completed" };
const CANCELED: StateName = { name: "Canceled", type: "canceled" };
const IN_PROGRESS = "state:in-progress";
const NEEDS_COMMANDER = "Needs Commander";
const STATE_PREFIX = "state:";
const PROJECT_PREFIX = "project:";
const PRIORITY_PREFIX = "priority:";
/** The priorities queue-github.sh accepts. The War Room does not show a priority; it only refuses what the Factory refuses. */
const PRIORITIES: ReadonlySet<string> = new Set(["urgent", "high", "medium", "low"]);

/** A closed issue is Done when GitHub says completed, Canceled otherwise (not planned, duplicate, no reason). */
const closedState = (reason: string | null): StateName => (reason === "COMPLETED" ? DONE : CANCELED);

/** The one known state label, or null when there are none, several, or an unknown one (queue-github.sh's rule). */
function openState(labels: readonly string[]): StateName | null {
  const states = labels.filter((l) => l.startsWith(STATE_PREFIX));
  return (states.length === 1 && states[0] !== undefined && STATE_LABELS.get(states[0])) || null;
}

/** The one project label naming a registered project, or null. */
function projectOf(labels: readonly string[]): string | null {
  const projects = labels.filter((l) => l.startsWith(PROJECT_PREFIX));
  const name = projects.length === 1 ? projects[0]?.slice(PROJECT_PREFIX.length) : undefined;
  return name !== undefined && repoOf(name) !== null ? name : null;
}

/** Zero priority labels, or exactly one naming a known priority (queue-github.sh's rule: a bad or a second one skips the ticket). */
function priorityOk(labels: readonly string[]): boolean {
  const priorities = labels.filter((l) => l.startsWith(PRIORITY_PREFIX));
  return priorities.length === 0 || (priorities.length === 1 && PRIORITIES.has(priorities[0]!.slice(PRIORITY_PREFIX.length)));
}

const isLogIssue = (n: number): boolean => (Object.values(QUEUE_ISSUES) as number[]).includes(n);

const earliest = (times: readonly string[]): string | null => times.reduce<string | null>((a, t) => (a === null || Date.parse(t) < Date.parse(a) ? t : a), null);

/** A PR cites a ticket the way queue-github.sh finds it: `GH-<n>` not inside a longer word or number. */
const TICKET_REF = /(?<![A-Za-z0-9-])GH-([1-9][0-9]*)(?![0-9])/g;
const citedTickets = (body: string): Set<string> => new Set([...body.matchAll(TICKET_REF)].map((m) => `GH-${m[1]}`));

/** Sentinel's review header (agent-comms protocol), anchored like the loop's own pattern. */
const ROUND = /^\[Sentinel\] Round [1-3]\/3/;
/** GraphQL names a bot account without the `[bot]` suffix the REST API shows, so both are compared without it. */
const withoutBotSuffix = (login: string) => login.replace(/\[bot\]$/, "");
/** Verified = the Sentinel App's own bot account. A person who registered the same name is a User, not a Bot. */
const isSentinelApp = (author: { __typename: string; login: string } | null): boolean =>
  author !== null && author.__typename === "Bot" && withoutBotSuffix(author.login) === withoutBotSuffix(SENTINEL_LOGIN);

// ---------------------------------------------------------------- the board

/** What the board adds to a `TicketBoard`: the two counts say what it could not show. */
export interface GitHubBoard extends TicketBoard {
  /** Open issues left off because they break the queue rules (not exactly one known state and one known project label). */
  skipped: number;
  /** True when there are more open PRs than the 50 whose reviews were read: some review rounds may be missing. */
  reviewsTruncated: boolean;
}

export interface BoardDeps {
  /** The read-only client. Defaults to a new one (which reads GITHUB_TOKEN). */
  http?: Pick<GitHubHttp, "graphql">;
  /** Injected in tests, used only when no `http` is given. */
  fetch?: typeof fetch;
  now?: () => number;
}

export async function getBoard(deps: BoardDeps = {}): Promise<GitHubBoard> {
  const http = deps.http ?? new GitHubHttp(deps.fetch ? { fetch: deps.fetch } : {});
  const now = (deps.now ?? Date.now)();
  const since = new Date(now - DONE_WINDOW_DAYS * DAY_MS).toISOString();
  // Independent reads, so in parallel; either failing fails the whole board (never half a board).
  const [issues, reviews] = await Promise.all([readIssues(http, since), readReviews(http)]);
  return assemble(issues, reviews, since);
}

interface IssuesRead {
  open: ParsedIssue[];
  closed: ParsedIssue[];
  truncated: boolean;
}

async function readIssues(http: Pick<GitHubHttp, "graphql">, since: string): Promise<IssuesRead> {
  const open: ParsedIssue[] = [];
  let closed: ParsedIssue[] = [];
  let truncated = false;
  let after: string | null = null;
  for (let page = 0; page < MAX_OPEN_PAGES; page++) {
    const vars: Record<string, unknown> = { owner: QUEUE_REPO.owner, name: QUEUE_REPO.name, after, since, withClosed: page === 0 };
    const answer: BoardData = await http.graphql(BOARD_QUERY, vars, { schema: boardData });
    const { repository } = answer;
    open.push(...repository.open.nodes);
    if (page === 0) {
      if (!repository.closed) throw new GitHubHttpError("bad-response", "unexpected shape for /graphql data at repository.closed");
      closed = repository.closed.nodes;
      truncated = repository.closed.pageInfo.hasNextPage;
    }
    const { hasNextPage, endCursor } = repository.open.pageInfo;
    if (!hasNextPage) return { open, closed, truncated };
    if (endCursor === null) throw new GitHubHttpError("bad-response", "unexpected shape for /graphql data at repository.open.pageInfo.endCursor");
    after = endCursor;
  }
  return { open, closed, truncated: true }; // a page past the cap still has more
}

function readReviews(http: Pick<GitHubHttp, "graphql">): Promise<ReviewsData> {
  return http.graphql(REVIEWS_QUERY, { search: `is:pr is:open user:${QUEUE_REPO.owner}` }, { schema: reviewsData });
}

function assemble({ open, closed, truncated }: IssuesRead, reviews: ReviewsData, since: string): GitHubBoard {
  const missions = new Map<number, Mission>();
  const activity: ActivityItem[] = [];
  let skipped = 0;
  // An issue seen on two pages (one moved while paging) counts once.
  const issues = new Map<number, { issue: ParsedIssue; isOpen: boolean }>();
  for (const issue of open) issues.set(issue.number, { issue, isOpen: true });
  for (const issue of closed) issues.set(issue.number, { issue, isOpen: false });

  for (const { issue, isOpen } of issues.values()) {
    const id = `GH-${issue.number}`;
    const labels = issue.labels.nodes.map((l) => l.name);
    const comments = issue.comments.nodes.map(reduceComment);
    const logIssue = isLogIssue(issue.number);

    let mission: Mission | null = null;
    if (!logIssue) {
      mission = isOpen ? openMission(id, issue, labels, comments) : closedMission(id, issue, labels, comments, since);
      if (mission === null && isOpen) skipped++;
      if (mission === null) continue; // a skipped or out-of-window issue leaves nothing behind
      missions.set(issue.number, mission);
    }
    // The log issues are not tickets, but their signed lines (dispatch runs) still show an agent is alive.
    activity.push(...signedLines(id, comments));
  }

  const onBoard = new Set([...missions.values()].map((m) => m.id));
  activity.push(...reviewRounds(reviews, onBoard));
  activity.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)); // newest first; ties keep their order

  return {
    missions: [...missions.entries()].sort(([a], [b]) => a - b).map(([, m]) => m),
    activity,
    truncated,
    skipped,
    reviewsTruncated: reviews.search.issueCount > REVIEW_PRS,
  };
}

/** An open issue as a ticket, or null when it breaks the queue rules (fail closed): one known state, one known project, no bad priority. */
function openMission(id: string, issue: ParsedIssue, labels: string[], comments: ReducedComment[]): Mission | null {
  const state = openState(labels);
  const project = projectOf(labels);
  // More labels than were read could hide a second state label: not safe to place.
  if (state === null || project === null || !priorityOk(labels) || issue.labels.pageInfo.hasNextPage) return null;
  return toMission(id, issue, labels, comments, state, project, issue.updatedAt);
}

/** A closed issue as Done or Canceled, when it closed inside the Done window. A missing project label is shown as no project. */
function closedMission(id: string, issue: ParsedIssue, labels: string[], comments: ReducedComment[], since: string): Mission | null {
  const closedAt = issue.closedAt ?? issue.updatedAt;
  // The update filter also returns issues closed long ago that got a late comment.
  if (Date.parse(closedAt) < Date.parse(since)) return null;
  // updatedAt is when it closed, so the Done window counts from the close, not from a later comment.
  return toMission(id, issue, labels, comments, closedState(issue.stateReason), projectOf(labels), closedAt);
}

function toMission(id: string, issue: ParsedIssue, labels: string[], comments: ReducedComment[], state: StateName, project: string | null, updatedAt: string): Mission {
  const repo = repoOf(project);
  return {
    id,
    title: safeText(issue.title),
    state: { ...state },
    project,
    projectUrl: repo === null ? null : `https://github.com/${repo}`,
    labels: labels.filter((l) => !l.startsWith(STATE_PREFIX) && !l.startsWith(PROJECT_PREFIX)).map((l) => safeText(l)),
    agent: newestSigner(comments),
    assignee: null,
    updatedAt,
    startedAt: earliest(issue.timelineItems.nodes.filter((e) => e.label.name === IN_PROGRESS).map((e) => e.createdAt)),
    url: issue.url,
    holdReason: state.name === NEEDS_COMMANDER ? holdReasonOf(comments) : null,
  };
}

/** The signed comments as activity items: signer, cleaned first line. Unsigned comments give nothing. */
function signedLines(id: string, comments: readonly ReducedComment[]): ActivityItem[] {
  return comments.flatMap((c) => (c.signed ? [{ issue: id, author: c.signer, excerpt: c.firstLine, createdAt: c.at }] : []));
}

/** Sentinel's `Round N/3` reviews on the open PRs, attached to the board tickets those PRs cite. */
function reviewRounds(reviews: ReviewsData, onBoard: ReadonlySet<string>): ActivityItem[] {
  return reviews.search.nodes.flatMap((hit) => {
    if (!("number" in hit)) return []; // not a pull request
    const tickets = [...citedTickets(hit.body)].filter((t) => onBoard.has(t));
    if (tickets.length === 0) return [];
    return hit.reviews.nodes.flatMap((r) => {
      const createdAt = r.submittedAt; // null while the review is still a draft
      if (createdAt === null || !ROUND.test(r.body)) return [];
      const verified = isSentinelApp(r.author);
      const excerpt = safeText(r.body.split(/\r?\n/)[0] ?? "");
      return tickets.map((issue) => ({ issue, author: verified ? "Sentinel" : "Sentinel (unverified)", excerpt, createdAt, verified }));
    });
  });
}
