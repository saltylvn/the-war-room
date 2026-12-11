// Project name → GitHub repo. The names are the queue's `project:<name>` labels. Mirrors columns 1–2 of the Factory registry
// (~/Builder/ops/projects.tsv); update it, this and repos.ts together when a project is added.
export interface ProjectRepo {
  /** Project name, exactly as in the registry (and the queue's `project:` label). */
  project: string;
  /** owner/repo on GitHub. */
  repo: string;
}

export const PROJECTS: readonly ProjectRepo[] = [
  { project: "Factory", repo: "saltylvn/the-factory" },
  { project: "mesa", repo: "saltylvn/mesa" },
  { project: "frisco", repo: "saltylvn/frisco" },
  { project: "scope", repo: "saltylvn/scope" },
  { project: "atlas", repo: "saltylvn/atlas-optim" },
  { project: "benchmark", repo: "saltylvn/benchmark" },
  { project: "handoff", repo: "saltylvn/handoff" },
  { project: "War Room", repo: "saltylvn/the-war-room" },
];

const BY_PROJECT: ReadonlyMap<string, string> = new Map(PROJECTS.map((p) => [p.project, p.repo]));

/** The project's repo, or null when the project is missing or not in the registry. */
export const repoOf = (project: string | null): string | null => (project === null ? null : (BY_PROJECT.get(project) ?? null));
