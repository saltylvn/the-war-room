import { homeIcon } from "@/lib/home-icon";

// The manifest's icons (lib/manifest.ts); iOS uses app/apple-icon.tsx.
const SIZES = { "192": 192, "512": 512 } as const;

export function generateStaticParams() {
  return Object.keys(SIZES).map((size) => ({ size }));
}
export const dynamicParams = false;

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  if (!Object.hasOwn(SIZES, size)) return new Response("Not found", { status: 404 });
  return homeIcon(SIZES[size as keyof typeof SIZES]);
}
