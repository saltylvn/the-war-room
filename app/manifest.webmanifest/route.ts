import { webManifest } from "@/lib/manifest";

// Served by a route handler, not app/manifest.ts: Next only adds crossorigin="use-credentials" to its own
// manifest link on preview deployments, and production is behind Vercel protection too (see app/layout.tsx).
export function GET() {
  return Response.json(webManifest(), { headers: { "Content-Type": "application/manifest+json" } });
}
