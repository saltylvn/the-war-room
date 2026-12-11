import { describe, expect, it } from "vitest";
import { ALLOWED_LINK_PREFIX } from "@/src/config/github";
import { pullRequest } from "./schema";

const pr = (html_url: string) => ({
  number: 7,
  title: "A pull request",
  html_url,
  created_at: "2026-12-11T08:00:00Z",
  user: { login: "someone", type: "User" },
  head: { sha: "abc" },
});

describe("pullRequest schema: the link a card renders", () => {
  it("accepts a PR link under the allowed prefix", () => {
    expect(pullRequest.safeParse(pr(`${ALLOWED_LINK_PREFIX}the-factory/pull/7`)).success).toBe(true);
  });
  it("rejects a link on another host or another account, so a card can never link out", () => {
    for (const url of ["https://evil.example/saltylvn/x/pull/7", "https://github.com/other/x/pull/7", "http://github.com/saltylvn/x/pull/7", "javascript:alert(1)", "https://github.com.evil.example/saltylvn/x"]) {
      expect(pullRequest.safeParse(pr(url)).success, url).toBe(false);
    }
  });
});
