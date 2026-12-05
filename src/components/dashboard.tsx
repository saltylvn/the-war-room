// The War Room view: pure render of loaded data (no I/O). React escapes all text,
// so Linear and GitHub content is always plain text; never use dangerouslySetInnerHTML here.
import type { PullRequestSummary } from "@/src/adapters/github/github-adapter";
import type { ActivityItem, Mission } from "@/src/adapters/linear/linear-adapter";
import type { DashboardData } from "@/src/data/load-dashboard";
import { agentStatus, type AgentStatus } from "@/src/domain/agents";
import { COLUMNS, opsBoard } from "@/src/domain/ops-board";
import { prHealth } from "@/src/domain/pr-health";

const time = (iso: string) => `${iso.slice(11, 16)} UTC`;
const Time = ({ iso }: { iso: string }) => <time dateTime={iso}>{time(iso)}</time>;

function Region({ id, title, span, children }: { id: string; title: string; span: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className={`card p-4 ${span}`}>
      <h2 id={id} className="eyebrow">{title}</h2>
      <div className="mt-3 text-sm">{children}</div>
    </section>
  );
}

function Notice({ source, reason }: { source: string; reason: string }) {
  return (
    <p role="status" className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink-2">
      <span aria-hidden="true" className="mr-2 inline-block h-2 w-2 rounded-full bg-orange" />
      {source} unavailable: {reason}
    </p>
  );
}

const MissionLink = ({ m }: { m: Pick<Mission, "id" | "url"> }) => (
  <a href={m.url} className="font-mono text-green underline-offset-2 hover:underline">{m.id}</a>
);

const CHIP_LABEL: Record<AgentStatus["activity"]["kind"], string> = { idle: "idle", on_mission: "on mission", reviewing: "reviewing", planned: "planned" };

function Chip({ status }: { status: AgentStatus }) {
  const k = status.activity.kind;
  const tone =
    k === "on_mission" ? "bg-green text-on-green" : k === "reviewing" ? "bg-surface-2 text-ink" : k === "planned" ? "border border-line-strong text-ink-2" : "text-ink-3";
  return <span className={`rounded-full px-2 py-0.5 font-mono text-xs ${tone}`}>{CHIP_LABEL[k]}</span>;
}

function Roster({ data, now }: { data: DashboardData; now: Date }) {
  if (data.linear.status !== "ok") return <Notice source="Linear" reason={data.linear.reason} />;
  const { missions, activity } = data.linear.data;
  const roster = agentStatus(missions, activity, now);
  const byId = new Map(missions.map((m) => [m.id, m]));
  return (
    <ul className="space-y-3">
      <li>
        <div className="flex items-center justify-between">
          <span className="font-medium">Commander</span>
          <span className={`font-mono text-xs ${roster.commanderQueue.length ? "text-orange-ink" : "text-ink-3"}`}>
            {roster.commanderQueue.length} waiting
          </span>
        </div>
        {roster.commanderQueue.length > 0 && (
          <ul className="mt-1 space-y-1">
            {roster.commanderQueue.map((m) => (
              <li key={m.id} className="text-ink-2"><MissionLink m={m} /> {m.title}</li>
            ))}
          </ul>
        )}
      </li>
      {roster.agents.map((a) => (
        <li key={a.callSign} className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">{a.callSign}</span>
          <span className="flex items-center gap-2">
            <Chip status={a} />
            {"missions" in a.activity &&
              a.activity.missions.map((id) => {
                const m = byId.get(id);
                return m ? <MissionLink key={id} m={m} /> : null;
              })}
          </span>
        </li>
      ))}
    </ul>
  );
}

function OpsBoard({ data, now }: { data: DashboardData; now: Date }) {
  if (data.linear.status !== "ok") return <Notice source="Linear" reason={data.linear.reason} />;
  const board = opsBoard(data.linear.data.missions, now);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-5">
        {COLUMNS.map((col) => (
          <div key={col}>
            <h3 className="font-mono text-xs uppercase text-ink-2">{col} <span className="text-ink-3">{board[col].length}</span></h3>
            <ul className="mt-2 space-y-2">
              {board[col].map((m) => (
                <li key={m.id} className="rounded-lg border border-line p-2">
                  <MissionLink m={m} />
                  <p className="text-ink-2">{m.title}</p>
                  {m.agent && <p className="font-mono text-xs text-ink-3">{m.agent}</p>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {data.linear.data.truncated && <p className="mt-2 text-xs text-ink-3">Showing the 250 most recently updated missions.</p>}
    </>
  );
}

const CI_TONE: Record<PullRequestSummary["ci"], string> = { FAIL: "text-orange-ink", pending: "text-ink-2", none: "text-ink-3", pass: "text-green" };

function PrRow({ p }: { p: PullRequestSummary }) {
  return (
    <li className="flex items-baseline justify-between gap-2">
      <span className="min-w-0">
        <a href={p.url} className="font-mono text-green underline-offset-2 hover:underline">{p.repo.split("/")[1]}#{p.number}</a>{" "}
        <span className="text-ink-2">{p.title}</span>
        {p.draft && <span className="ml-1 text-xs text-ink-3">draft</span>}
      </span>
      <span className={`shrink-0 font-mono text-xs ${CI_TONE[p.ci]}`}>{p.ci}</span>
    </li>
  );
}

function Prs({ data }: { data: DashboardData }) {
  if (data.github.status !== "ok") return <Notice source="GitHub" reason={data.github.reason} />;
  const h = prHealth(data.github.data);
  return (
    <>
      <p className="font-mono text-xs text-ink-3">{h.totals.open} open · {h.totals.failing} failing · {h.totals.pending} pending</p>
      {h.pullRequests.length === 0 && h.bots.length === 0 && <p className="mt-2 text-ink-3">No open pull requests.</p>}
      <ul className="mt-2 space-y-1">{h.pullRequests.map((p) => <PrRow key={p.url} p={p} />)}</ul>
      {h.bots.length > 0 && (
        <>
          <h3 className="mt-3 font-mono text-xs uppercase text-ink-2">Bots {h.bots.length}</h3>
          <ul className="mt-1 space-y-1">{h.bots.map((p) => <PrRow key={p.url} p={p} />)}</ul>
        </>
      )}
      {h.unavailable.map((u) => <p key={u.repo} className="mt-2 text-xs text-ink-3">{u.repo}: {u.reason}</p>)}
    </>
  );
}

function Activity({ data }: { data: DashboardData }) {
  if (data.linear.status !== "ok") return <Notice source="Linear" reason={data.linear.reason} />;
  const items: ActivityItem[] = data.linear.data.activity;
  if (items.length === 0) return <p className="text-ink-3">No recent comments.</p>;
  return (
    <ol className="space-y-2">
      {items.map((a, i) => (
        <li key={`${a.createdAt}-${i}`}>
          <p className="font-mono text-xs text-ink-3"><Time iso={a.createdAt} /> · {a.issue ?? "—"} · {a.author}</p>
          <p className="text-ink-2">{a.excerpt}</p>
        </li>
      ))}
    </ol>
  );
}

function needsAttention(data: DashboardData, now: Date): boolean {
  if (data.linear.status !== "ok" || data.github.status !== "ok") return true;
  const { missions, activity } = data.linear.data;
  return agentStatus(missions, activity, now).commanderQueue.length > 0 || prHealth(data.github.data).totals.failing > 0;
}

export function Dashboard({ data, now }: { data: DashboardData; now: Date }) {
  const attention = needsAttention(data, now);
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Skip to main content
      </a>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className={`h-3 w-3 rounded-full ${attention ? "bg-orange" : "bg-green"}`} />
          <h1 className="text-base text-green">War Room</h1>
          <span className={`font-mono text-xs ${attention ? "text-orange-ink" : "text-green"}`}>{attention ? "Needs attention" : "All clear"}</span>
        </div>
        <p className="font-mono text-xs text-ink-3">
          Stand-down: unknown · Updated <Time iso={data.fetchedAt} />
        </p>
      </header>
      <main id="main" className="mx-auto grid max-w-7xl gap-4 p-4 sm:p-6 lg:grid-cols-3">
        <Region id="roster" title="Roster" span="lg:col-span-1"><Roster data={data} now={now} /></Region>
        <Region id="ops-board" title="Ops board" span="lg:col-span-2"><OpsBoard data={data} now={now} /></Region>
        <Region id="prs-ci" title="PRs + CI" span="lg:col-span-2"><Prs data={data} /></Region>
        <Region id="activity" title="Activity" span="lg:col-span-1"><Activity data={data} /></Region>
      </main>
    </>
  );
}
