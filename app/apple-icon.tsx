import { homeIcon } from "@/lib/home-icon";

// Home-screen icon (iOS), rendered from the same logo source as app/icon.svg.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return homeIcon(180);
}
