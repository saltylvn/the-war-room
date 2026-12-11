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
});
