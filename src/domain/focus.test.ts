import { describe, expect, it } from "vitest";
import { focusHref, projectSlug, resolveFocus } from "./focus";

describe("resolveFocus", () => {
  it("no parameter, or an empty one, means every project", () => {
    expect(resolveFocus(undefined)).toEqual({ kind: "all" });
    expect(resolveFocus("")).toEqual({ kind: "all" });
    expect(resolveFocus("   ")).toEqual({ kind: "all" });
  });

  it("matches a project by its slug, case-insensitive", () => {
    expect(resolveFocus("frisco")).toEqual({ kind: "project", project: "frisco", repo: "saltylvn/frisco" });
    expect(resolveFocus("War-Room")).toEqual({ kind: "project", project: "War Room", repo: "saltylvn/the-war-room" });
    expect(resolveFocus("factory")).toEqual({ kind: "project", project: "Factory", repo: "saltylvn/the-factory" });
  });

  it("matches a project by its repo name, with or without the owner", () => {
    expect(resolveFocus("the-factory")).toMatchObject({ kind: "project", project: "Factory" });
    expect(resolveFocus("saltylvn/atlas-optim")).toMatchObject({ kind: "project", project: "atlas" });
  });

  it("uses the first value of a repeated parameter", () => {
    expect(resolveFocus(["scope", "frisco"])).toMatchObject({ project: "scope" });
  });

  it("anything else is unknown, never a guess, and its text is not kept", () => {
    expect(resolveFocus("nope")).toEqual({ kind: "unknown" });
    expect(resolveFocus("<script>")).toEqual({ kind: "unknown" });
    expect(resolveFocus("unassigned")).toEqual({ kind: "unknown" });
    expect(resolveFocus("f".repeat(65))).toEqual({ kind: "unknown" });
  });
});

describe("projectSlug and focusHref", () => {
  it("slug every registry name to a link that resolves back to it", () => {
    for (const name of ["Factory", "War Room", "frisco", "atlas"]) {
      expect(resolveFocus(projectSlug(name))).toMatchObject({ project: name });
    }
    expect(focusHref("War Room")).toBe("?project=war-room");
  });
});
