import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio, FILLS, NON_TEXT_ON_LIGHT, TEXT_PAIRS, THEMES, type Theme } from "./tokens";

const AA = 4.5;

describe("contrastRatio", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });

  it("rejects a malformed colour", () => {
    expect(() => contrastRatio("yellow", "#ffffff")).toThrow(/hex/);
  });
});

describe.each(Object.keys(THEMES) as Theme[])("%s theme", (theme) => {
  const t = THEMES[theme];

  it.each(TEXT_PAIRS)("text %s on %s meets WCAG AA", (text, bg) => {
    expect(contrastRatio(t[text], t[bg])).toBeGreaterThanOrEqual(AA);
  });
});

describe("Factory palette", () => {
  it("has the four fills, each with on-color text that meets AA in both themes", () => {
    for (const fill of FILLS) expect(TEXT_PAIRS).toContainEqual(["on-color", fill]);
  });

  it("lists yellow and blue (and every fill) as never-text on light surfaces", () => {
    expect(NON_TEXT_ON_LIGHT).toEqual(expect.arrayContaining(["yellow", "blue", ...FILLS]));
    for (const [text] of TEXT_PAIRS) expect(NON_TEXT_ON_LIGHT).not.toContain(text);
  });

  it("would fail AA if a fill were used as text on light", () => {
    // Guards the rule above: these hues really are too light for small text.
    for (const token of NON_TEXT_ON_LIGHT) {
      expect(contrastRatio(THEMES.light[token], THEMES.light.surface)).toBeLessThan(AA);
    }
  });
});

describe("globals.css", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const [light = "", dark = ""] = css.split("@media (prefers-color-scheme: dark)");

  it.each(Object.keys(THEMES.light))("declares --%s with the token values", (name) => {
    const key = name as keyof typeof THEMES.light;
    expect(light).toContain(`--${name}: ${THEMES.light[key]};`);
    expect(dark).toContain(`--${name}: ${THEMES.dark[key]};`);
  });
});
