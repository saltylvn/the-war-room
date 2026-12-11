// The one place outside the adapters that reads the environment (docs/architecture.md).
// Adapters read their own tokens; everything else gets its flags from here. Server-only: never in a client bundle.
import "server-only";

/** The flags fixture mode depends on (see src/data/fixture-sources.ts). */
export const fixtureFlags = (): Record<string, string | undefined> => ({
  WAR_ROOM_FIXTURES: process.env.WAR_ROOM_FIXTURES,
  WAR_ROOM_DEMO: process.env.WAR_ROOM_DEMO,
  VERCEL: process.env.VERCEL,
  // Whether a token is configured, never its value: the token itself is read only in the GitHub adapter.
  GITHUB_TOKEN_SET: process.env.GITHUB_TOKEN ? "1" : undefined,
});
