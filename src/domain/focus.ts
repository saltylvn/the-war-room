// Project focus: which one project the page is narrowed to, from the `?project=` query parameter.
// The parameter is untrusted (anyone can edit a URL), so it only ever selects a registry project by its
// slug; its own text is never printed or put in a link. Pure: no I/O.
import { PROJECTS } from "@/src/config/projects";

/** A URL-safe slug for a project name: "War Room" → "war-room", "Factory" → "factory". */
export const projectSlug = (project: string): string =>
  project.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The query string that focuses a project: `?project=frisco`. */
export const focusHref = (project: string): string => `?project=${projectSlug(project)}`;

/** No focus (every project), a registry project, or a parameter that names none (shown as a plain notice). */
export type Focus = { kind: "all" } | { kind: "project"; project: string; repo: string } | { kind: "unknown" };

export const ALL: Focus = { kind: "all" };

/** Longest parameter even looked at: anything longer cannot be a project slug or repo name. */
const MAX_PARAM = 64;

/**
 * Resolves `?project=` to a registry project. Accepts the project's slug ("frisco", "war-room", "factory")
 * or its repo's name ("the-factory", "saltylvn/the-war-room"), case-insensitive. A repeated parameter
 * uses the first value. Missing or empty: every project.
 */
export function resolveFocus(param: string | readonly string[] | undefined): Focus {
  const raw = (typeof param === "string" ? param : param?.[0])?.trim() ?? "";
  if (raw === "") return ALL;
  if (raw.length > MAX_PARAM) return { kind: "unknown" };
  const wanted = raw.toLowerCase();
  const hit = PROJECTS.find(
    (p) => projectSlug(p.project) === wanted || p.repo.toLowerCase() === wanted || p.repo.split("/")[1]!.toLowerCase() === wanted,
  );
  return hit ? { kind: "project", project: hit.project, repo: hit.repo } : { kind: "unknown" };
}
