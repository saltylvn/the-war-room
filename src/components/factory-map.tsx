// Factory map: a hand-built SVG of how the Factory is wired and which agents are active.
// Fixed layout (a const table), no layout library, no motion. Pure: props in, markup out.
import { useId } from "react";
import { CALL_SIGNS, describeActivity, type AgentActivity, type AgentStatus, type CallSign } from "@/src/domain/agents";

type NodeKey = "commander" | "linear" | "github" | Lowercase<CallSign>;
type NodeState = "active" | "idle" | "planned";

const W = 360;
const H = 376;
const NODE_W = 96;
const NODE_H = 48;

/** Top-left corner of each node in viewBox units. Commander on top, Linear centre, GitHub beside it. */
const LAYOUT: Record<NodeKey, { x: number; y: number }> = {
  commander: { x: 132, y: 8 },
  overwatch: { x: 8, y: 104 },
  planner: { x: 256, y: 104 },
  linear: { x: 132, y: 200 },
  github: { x: 256, y: 200 },
  recon: { x: 8, y: 320 },
  breacher: { x: 132, y: 320 },
  sentinel: { x: 256, y: 320 },
};

interface Edge {
  from: [number, number];
  to: [number, number];
  label?: { text: string; x: number; y: number; anchor: "start" | "middle" | "end" };
}

/** Flows between nodes (arrow = direction). Points sit on node borders; labels sit beside the line. */
const EDGES: readonly Edge[] = [
  { from: [180, 56], to: [180, 200], label: { text: "green light", x: 186, y: 132, anchor: "start" } },
  { from: [56, 104], to: [132, 40], label: { text: "sitrep", x: 82, y: 64, anchor: "end" } },
  { from: [146, 200], to: [92, 152] },
  { from: [268, 152], to: [214, 200], label: { text: "plan", x: 248, y: 186, anchor: "start" } },
  { from: [228, 224], to: [256, 224] },
  { from: [88, 320], to: [148, 248], label: { text: "intel", x: 110, y: 280, anchor: "end" } },
  { from: [180, 248], to: [180, 320] },
  { from: [212, 320], to: [272, 248], label: { text: "PR", x: 224, y: 292, anchor: "end" } },
  { from: [304, 320], to: [304, 248], label: { text: "review", x: 310, y: 288, anchor: "start" } },
];

const HUBS = [
  { key: "linear", name: "Linear", note: "the blackboard" },
  { key: "github", name: "GitHub", note: "pull requests and CI" },
] as const;

/** On a mission or reviewing is active. Planned stays neutral, with a hint. */
function stateOf(a: AgentActivity): NodeState {
  switch (a.kind) {
    case "on_mission":
    case "reviewing":
      return "active";
    case "planned":
      return "planned";
    case "idle":
      return "idle";
  }
}

/** "SLTY-36" or "SLTY-36 +2" so it fits inside a node. */
const shortIds = (missions: string[]) => (missions.length > 1 ? `${missions[0]} +${missions.length - 1}` : (missions[0] ?? ""));

const badgeText = (n: number) => (n > 99 ? "99+" : String(n));

const NODE_STYLE: Record<NodeState, { fill: string; stroke: string; ink: string; sub: string }> = {
  active: { fill: "var(--blue)", stroke: "var(--blue)", ink: "var(--on-color)", sub: "var(--on-color)" },
  idle: { fill: "var(--surface)", stroke: "var(--line-strong)", ink: "var(--ink)", sub: "var(--ink-3)" },
  planned: { fill: "var(--surface)", stroke: "var(--line-strong)", ink: "var(--ink)", sub: "var(--ink-3)" },
};

const HAIRLINE = { strokeWidth: 1, vectorEffect: "non-scaling-stroke" } as const;

function Box({ x, y, fill, stroke }: { x: number; y: number; fill: string; stroke: string }) {
  return <rect x={x} y={y} width={NODE_W} height={NODE_H} rx={12} fill={fill} stroke={stroke} {...HAIRLINE} />;
}

/** DM Mono glyphs are 0.6em wide; the sub-line keeps 6px padding on each side of the node. */
const SUB_MAX = NODE_W - 12;

/** Mono sub-line; squeezed (never clipped) when it would overflow the node. */
function SubLine({ x, y, text, fill }: { x: number; y: number; text: string; fill: string }) {
  const size = text.length > 12 ? 9 : 10;
  const fit = text.length * size * 0.6 > SUB_MAX ? { textLength: SUB_MAX, lengthAdjust: "spacingAndGlyphs" as const } : {};
  return <text x={x} y={y} textAnchor="middle" fontSize={size} fill={fill} className="font-mono" {...fit}>{text}</text>;
}

/** Node name (Aspekta) and an optional mono sub-line (ids, notes). */
function Label({ x, y, name, sub, ink, subInk }: { x: number; y: number; name: string; sub?: string; ink: string; subInk: string }) {
  const cx = x + NODE_W / 2;
  return (
    <>
      <text x={cx} y={sub ? y + 21 : y + 29} textAnchor="middle" fontSize={13} fill={ink} className="font-display">{name}</text>
      {sub && <SubLine x={cx} y={y + 37} text={sub} fill={subInk} />}
    </>
  );
}

export function FactoryMap({ agents, commanderCount }: { agents: AgentStatus[]; commanderCount: number }) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const descId = `${uid}-desc`;
  const arrowId = `${uid}-arrow`.replace(/[^\w-]/g, "");

  const roster = CALL_SIGNS.map((callSign) => {
    const activity = agents.find((a) => a.callSign === callSign)?.activity ?? { kind: "idle" as const };
    return { callSign, key: callSign.toLowerCase() as Lowercase<CallSign>, activity, state: stateOf(activity) };
  });
  const activeCount = roster.filter((r) => r.state === "active").length;
  const waiting = Math.max(0, Math.floor(commanderCount));
  const commanderNote = waiting > 0 ? `${waiting} waiting on the Commander` : "nothing waiting";
  const c = LAYOUT.commander;

  return (
    <figure className="m-0">
      <svg
        role="img"
        aria-labelledby={`${titleId} ${descId}`}
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        className="block h-auto max-w-[36rem]"
      >
        <title id={titleId}>Factory map</title>
        <desc id={descId}>
          {`The Commander green-lights missions on Linear, the blackboard. Planner plans, Recon adds intel, Breacher opens PRs on GitHub, Sentinel reviews them, Overwatch sends the sitrep. ${activeCount} of ${CALL_SIGNS.length} agents active; ${commanderNote}.`}
        </desc>
        <defs>
          <marker id={arrowId} viewBox="0 0 8 8" refX={7} refY={4} markerWidth={6} markerHeight={6} orient="auto-start-reverse">
            <path d="M0 0 L8 4 L0 8 z" fill="var(--ink-3)" />
          </marker>
        </defs>

        <g data-layer="edges">
          {EDGES.map((e, i) => (
            <line
              key={i}
              x1={e.from[0]} y1={e.from[1]} x2={e.to[0]} y2={e.to[1]}
              stroke="var(--line-strong)" markerEnd={`url(#${arrowId})`} {...HAIRLINE}
            />
          ))}
          {EDGES.flatMap((e) =>
            e.label ? [<text key={e.label.text} x={e.label.x} y={e.label.y} textAnchor={e.label.anchor} fontSize={10} fill="var(--ink-2)" className="font-mono">{e.label.text}</text>] : [],
          )}
        </g>

        <g data-node="commander" data-state={waiting > 0 ? "waiting" : "idle"} {...(waiting > 0 ? { "data-badge": waiting } : {})}>
          <Box x={c.x} y={c.y} fill="var(--surface)" stroke="var(--line-strong)" />
          <Label x={c.x} y={c.y} name="Commander" ink="var(--ink)" subInk="var(--ink-3)" />
          {waiting > 0 && (
            <>
              {/* On the top-right corner, low enough to stay inside the viewBox. */}
              <circle cx={c.x + NODE_W} cy={c.y + 12} r={11} fill="var(--red)" />
              <text x={c.x + NODE_W} y={c.y + 15.5} textAnchor="middle" fontSize={waiting > 99 ? 8 : 10} fill="var(--on-color)" className="font-mono">{badgeText(waiting)}</text>
            </>
          )}
        </g>

        {HUBS.map((h) => {
          const p = LAYOUT[h.key];
          return (
            <g key={h.key} data-node={h.key} data-state="hub">
              <Box x={p.x} y={p.y} fill="var(--surface-2)" stroke="var(--line-strong)" />
              <Label x={p.x} y={p.y} name={h.name} ink="var(--ink)" subInk="var(--ink-3)" />
            </g>
          );
        })}

        {roster.map((r) => {
          const p = LAYOUT[r.key];
          const s = NODE_STYLE[r.state];
          const sub = r.activity.kind === "idle" ? undefined : r.state === "planned" ? `planned ${shortIds(r.activity.missions)}` : shortIds(r.activity.missions);
          return (
            <g key={r.key} data-node={r.key} data-state={r.state}>
              <Box x={p.x} y={p.y} fill={s.fill} stroke={s.stroke} />
              <Label x={p.x} y={p.y} name={r.callSign} sub={sub} ink={s.ink} subInk={s.sub} />
            </g>
          );
        })}
      </svg>

      <ul className="sr-only">
        <li>{`Commander: ${commanderNote}`}</li>
        {HUBS.map((h) => <li key={h.key}>{`${h.name}: ${h.note}`}</li>)}
        {roster.map((r) => <li key={r.key}>{`${r.callSign}: ${describeActivity(r.activity)}`}</li>)}
      </ul>
    </figure>
  );
}
