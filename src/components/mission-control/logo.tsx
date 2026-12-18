// The Factory mark, inline in the header. Same shapes and colours as the tab icon (logoShape); the
// ink tile keeps the orange factory readable in both themes. Decorative: the h1 beside it already
// names the page.
import { logoShape } from "@/lib/logo";

export function Logo({ size = 28 }: { size?: number }) {
  const { radius, tile, factory } = logoShape("icon");
  return (
    <svg aria-hidden="true" focusable="false" data-logo="factory" width={size} height={size} viewBox="0 0 64 64" className="shrink-0">
      <rect width="64" height="64" rx={radius} fill={tile} />
      <path d={factory.d} fill={factory.fill} />
    </svg>
  );
}
