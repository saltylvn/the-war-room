// The one place outside the adapters that reads the environment (docs/architecture.md).
// Adapters read their own tokens; everything else gets its flags from here. Server-only: never in a client bundle.
import "server-only";

/** The flags fixture mode depends on (see src/data/fixture-sources.ts). */
export const fixtureFlags = (): Record<string, string | undefined> => ({
  WAR_ROOM_FIXTURES: process.env.WAR_ROOM_FIXTURES,
  VERCEL: process.env.VERCEL,
});

/** The Setup panel's write passphrase (Vercel Sensitive); empty means the panel is read-only. Never log it. */
export const setupPassphrase = (): string => process.env.SETUP_PASSPHRASE ?? "";
