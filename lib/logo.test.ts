import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RING, logoSvg } from "./logo";
import { THEMES } from "./tokens";

describe("logo", () => {
  it("draws the five loop stages in order, review neutral", () => {
    expect(RING).toEqual(["yellow", "blue", "line-strong", "red", "green"]);
    const svg = logoSvg("icon");
    const strokes = [...svg.matchAll(/stroke="(#[0-9a-f]{6})"/g)].map((m) => m[1]);
    expect(strokes).toEqual(RING.map((t) => THEMES.light[t]));
  });

  it("app/icon.svg matches the generated icon (no drift)", () => {
    const file = readFileSync(new URL("../app/icon.svg", import.meta.url), "utf8").trim();
    expect(file).toBe(logoSvg("icon"));
  });

  it("only the browser icon adapts to dark mode; the apple icon has a solid tile", () => {
    expect(logoSvg("icon")).toContain("prefers-color-scheme:dark");
    expect(logoSvg("icon")).not.toContain("<rect");
    expect(logoSvg("apple")).not.toContain("prefers-color-scheme");
    expect(logoSvg("apple")).toContain(`fill="${THEMES.light.canvas}"`);
  });
});
