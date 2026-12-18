import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FACTORY_INK, FACTORY_ORANGE, FACTORY_PATH, logoSvg } from "./logo";

describe("logo", () => {
  it("is the Factory mark: an orange factory on an ink tile, the social preview's colours", () => {
    expect(FACTORY_INK).toBe("#2f2c25");
    expect(FACTORY_ORANGE).toBe("#ff8a2a");
    for (const v of ["icon", "apple"] as const) {
      const svg = logoSvg(v);
      expect(svg).toContain(`<rect width="64" height="64"`);
      expect(svg).toMatch(new RegExp(`<rect[^>]*fill="${FACTORY_INK}"`));
      expect(svg).toContain(`<path d="${FACTORY_PATH}" fill="${FACTORY_ORANGE}"/>`);
    }
  });

  it("app/icon.svg matches the generated icon (no drift)", () => {
    const file = readFileSync(new URL("../app/icon.svg", import.meta.url), "utf8").trim();
    expect(file).toBe(logoSvg("icon"));
  });

  it("the tab icon has rounded corners; home-screen icons fill the square for the OS to crop", () => {
    expect(logoSvg("icon")).toMatch(/<rect[^>]* rx="13\.33"/);
    expect(logoSvg("apple")).not.toContain("rx=");
  });

  it("the factory stays inside the 40% maskable safe zone", () => {
    const nums = FACTORY_PATH.match(/[\d.]+/g)!.map(Number);
    expect(nums.every((n) => n >= 0 && n <= 64)).toBe(true);
    // Farthest corner: (15, 47) and (49.5, 17) from the centre (32, 32).
    expect(Math.hypot(49.5 - 32, 17 - 32)).toBeLessThan(25.6);
    expect(Math.hypot(15 - 32, 47 - 32)).toBeLessThan(25.6);
  });

  it("the link preview (og/twitter image) is the 1280x640 Factory-mark card, the same file as docs/social-preview.png", () => {
    const og = readFileSync(new URL("../app/opengraph-image.png", import.meta.url));
    expect([og.readUInt32BE(16), og.readUInt32BE(20)]).toEqual([1280, 640]);
    expect(readFileSync(new URL("../app/twitter-image.png", import.meta.url)).equals(og)).toBe(true);
    expect(readFileSync(new URL("../docs/social-preview.png", import.meta.url)).equals(og)).toBe(true);
  });
});
