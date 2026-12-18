import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FACTORY_CONFIG_FILES } from "@/src/adapters/github/__fixtures__/factory-config";
import { parseFactoryConfig } from "@/src/domain/guardrails";
import { GuardrailsPanel } from "./guardrails-panel";

const parsed = parseFactoryConfig(FACTORY_CONFIG_FILES, new Date("2026-12-18T12:00:00Z"));
if (!parsed.ok) throw new Error(parsed.reason);
const settings = { status: "ok" as const, data: { mode: "guarded" as const, repos: [], updatedAt: "2026-12-17T00:00:00Z" } };

describe("GuardrailsPanel", () => {
  const html = renderToStaticMarkup(
    <GuardrailsPanel config={{ status: "ok", data: parsed.config }} killSwitch={{ on: false, reason: null, since: null, reportedAt: null }} settings={settings as never} buildsToday={0} n={3} />,
  );

  it("lists every rail with its state and a link to its source on the Factory repo", () => {
    expect([...html.matchAll(/data-rail=/g)]).toHaveLength(8);
    expect(html).toContain('data-rail="merge-gate" data-state="off"');
    expect(html).toContain('href="https://github.com/saltylvn/the-factory/blob/main/ops/risky-paths.txt"');
    expect(html).toContain("6 of 8 rails live");
  });

  it("numbers the section outside its heading", () => {
    expect(html).toContain('data-section-n="3"');
    expect(html).toMatch(/<h2 id="guardrails" class="eyebrow">Guardrails · policy as code<\/h2>/);
  });

  it("shows unknown rails and a notice when the config can't be read", () => {
    const down = renderToStaticMarkup(
      <GuardrailsPanel config={{ status: "unavailable", reason: "rate limited" }} killSwitch={{ on: null }} settings={{ status: "unavailable", reason: "x" }} buildsToday={null} />,
    );
    expect(down).toContain("Factory config unavailable: rate limited");
    expect(down).toContain('data-rail="merge-gate" data-state="unknown"');
  });
});
