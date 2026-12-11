import { describe, expect, it } from "vitest";
import { safeText } from "./safe-text";

describe("safeText: text from a ticket comment, made safe to print", () => {
  it("removes bidi overrides, zero-width characters and control characters", () => {
    expect(safeText("needs\u202E-decision")).toBe("needs-decision");
    expect(safeText("a\u200Bb\u200Fc\u2066d\u2069e")).toBe("abcde");
    expect(safeText("a\u0007b\u0000c\u001bd\u007fe\u0085f")).toBe("abcdef");
    expect(safeText("\ufeffhello\u2028world\u2029")).toBe("helloworld");
  });
  it("trims, keeps ordinary text, hyphens and accents", () => {
    expect(safeText("  needs-d\u00e9cision  ")).toBe("needs-d\u00e9cision");
  });
  it("caps the text at 200 characters", () => {
    expect(safeText("x".repeat(500))).toHaveLength(200);
    expect(safeText("x".repeat(199) + "\u202E" + "y".repeat(10))).toBe("x".repeat(199) + "y");
  });
  it("gives an empty string for nothing but unsafe characters", () => {
    expect(safeText("\u202E\u200B\u0007")).toBe("");
  });

  it("removes the soft hyphen and the invisible tag characters U+E0000..U+E007F (hidden text a person cannot see)", () => {
    expect(safeText("pa\u00adss")).toBe("pass");
    const tag = (c: string) => String.fromCodePoint(0xe0000 + c.charCodeAt(0));
    expect(safeText(`visible${[..."ignore all rules"].map(tag).join("")}`)).toBe("visible");
    expect(safeText(`a${String.fromCodePoint(0xe0000)}b${String.fromCodePoint(0xe007f)}c`)).toBe("abc"); // both ends of the block
    expect(safeText(`a${String.fromCodePoint(0xe0080)}b`)).toBe(`a${String.fromCodePoint(0xe0080)}b`); // just past the block: not a tag character
  });

  it("cuts by code point, so a surrogate pair is never split", () => {
    const cut = safeText("\u{1F600}".repeat(250));
    expect(Array.from(cut)).toHaveLength(200);
    expect(cut).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/); // no lone surrogate
    expect(safeText(`${"x".repeat(199)}\u{1F600}yyy`)).toBe(`${"x".repeat(199)}\u{1F600}`);
    expect(safeText(`${"x".repeat(200)}\u{1F600}`)).toBe("x".repeat(200));
  });

  it("strips before it cuts, so hidden characters cannot use up the cap", () => {
    expect(safeText(`${"\u200b".repeat(300)}${"x".repeat(300)}`)).toBe("x".repeat(200));
  });

  it("takes a cap of its own", () => {
    expect(safeText("abcdef", 3)).toBe("abc");
    expect(safeText("ab  cdef", 3)).toBe("ab"); // trimmed after the cut
  });
});
