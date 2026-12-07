import { ImageResponse } from "next/og";
import { logoSvg } from "@/lib/logo";

// Home-screen icon (iOS), rendered from the same logo source as app/icon.svg.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  const src = `data:image/svg+xml;base64,${Buffer.from(logoSvg("apple")).toString("base64")}`;
  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain <img>, not next/image
    <img src={src} width={size.width} height={size.height} alt="" />,
    size,
  );
}
