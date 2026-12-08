// The Loop mark, inline in the header. Same arcs as the tab icon (logoShape), coloured with the
// theme's CSS variables so Overwatch's ink arc turns light ink in dark mode. Decorative: the h1
// beside it already names the page.
import { logoShape } from "@/lib/logo";

export function Logo({ size = 24 }: { size?: number }) {
  const { arcs, centre, dot, stroke } = logoShape("icon");
  return (
    <svg aria-hidden="true" focusable="false" data-logo="loop" width={size} height={size} viewBox="0 0 64 64" className="shrink-0">
      <g fill="none" strokeWidth={stroke}>
        {arcs.map(({ token, d }) => (
          <path key={token} d={d} stroke={`var(--${token})`} />
        ))}
      </g>
      <circle cx={centre} cy={centre} r={dot} fill="var(--green)" />
    </svg>
  );
}
