import { ImageResponse } from "next/og";
import { logoSvg } from "./logo";

/** Home-screen icon sizes: 180 for iOS (apple-touch-icon), 192 and 512 for the web app manifest. */
export const HOME_ICON_SIZES = [180, 192, 512] as const;
export type HomeIconSize = (typeof HOME_ICON_SIZES)[number];

/** The image every home-screen icon draws: logoSvg("apple"), the one logo source, as a data URL. */
export function homeIconSource(): string {
  return `data:image/svg+xml;base64,${Buffer.from(logoSvg("apple")).toString("base64")}`;
}

/**
 * The Factory mark on a full-bleed ink tile, as a square PNG. Drawn from logoSvg("apple"), the one logo source.
 * The factory sits inside the maskable safe zone (farthest corner 22.9 of 64 < 40%), so Android can crop it to any shape.
 */
export function homeIcon(size: HomeIconSize): ImageResponse {
  const src = homeIconSource();
  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain <img>, not next/image
    <img src={src} width={size} height={size} alt="" />,
    { width: size, height: size },
  );
}
