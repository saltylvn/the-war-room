import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HoldReasonChip, holdReasonLabel } from "./hold-reason-chip";

const render = (reason: string | null | undefined) => renderToStaticMarkup(<HoldReasonChip reason={reason} />);
const text = (h: string) => h.replace(/<[^>]+>/g, "");

describe("holdReasonLabel", () => {
  it("humanizes a slug by turning hyphens into spaces", () => {
    expect(holdReasonLabel("failed-verification")).toBe("failed verification");
    expect(holdReasonLabel("needs-decision")).toBe("needs decision");
    expect(holdReasonLabel("blocked")).toBe("blocked");
  });

  it("reads `unexplained` (and an empty slug) as no reason given", () => {
    expect(holdReasonLabel("unexplained")).toBe("no reason given");
    expect(holdReasonLabel("")).toBe("no reason given");
    expect(holdReasonLabel("  ")).toBe("no reason given");
  });
});

describe("HoldReasonChip", () => {
  it("shows the humanized reason as text, with a screen-reader prefix", () => {
    const h = render("failed-verification");
    expect(h).toContain("data-hold-chip");
    expect(text(h)).toBe("Hold reason: failed verification");
    expect(h).toMatch(/<span class="sr-only">Hold reason: <\/span>/);
  });

  it("shows `unexplained` as 'no reason given'", () => {
    expect(text(render("unexplained"))).toBe("Hold reason: no reason given");
  });

  it("draws nothing for a ticket that is not held (null or absent reason)", () => {
    expect(render(null)).toBe("");
    expect(render(undefined)).toBe("");
  });

  it("renders an injection-shaped reason as inert plain text", () => {
    const evil = '<script>alert(1)</script><img src=x onerror=alert(1)> "><a href="https://evil.example">x</a> javascript:alert(1)';
    const h = render(evil);
    // Only the chip's own two spans and its bdi isolate exist; the hostile text is escaped (its "<" is "&lt;"), so no tag or attribute came from it.
    expect([...h.matchAll(/<([a-z][a-z0-9]*)/gi)].map((m) => m[1])).toEqual(["span", "span", "bdi"]);
    expect([...h.matchAll(/<[^>]*>/g)].filter((m) => /href|onerror|src=/i.test(m[0]))).toEqual([]);
    expect(h).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(h).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("wraps long text instead of overflowing the card", () => {
    expect(render("a".repeat(200))).toContain("wrap-anywhere");
  });
});

describe("HoldReasonChip: untrusted text", () => {
  const BIDI = String.fromCharCode(0x202e), ZERO = String.fromCharCode(0x200b), BELL = String.fromCharCode(7);
  it("never prints bidi, zero-width or control characters from the reason", () => {
    const html = render("needs" + BIDI + "-dec" + ZERO + "ision" + BELL);
    expect(html).not.toContain(BIDI);
    expect(html).not.toContain(ZERO);
    expect(html).not.toContain(BELL);
    expect(text(html)).toContain("needs decision");
  });
  it("isolates the label so it cannot reorder the text around it", () => {
    expect(render("needs-decision")).toMatch(/<bdi>needs decision<\/bdi>/);
  });
  it("reads a reason that is only unsafe characters as no reason given", () => {
    expect(text(render(BIDI + ZERO))).toContain("no reason given");
  });
});
