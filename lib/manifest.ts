import type { MetadataRoute } from "next";
import { THEMES } from "./tokens";

export const MANIFEST_PATH = "/manifest.webmanifest";

/** Web app manifest: what Android and installed-app mode use for the home-screen name and icon. */
export function webManifest(): MetadataRoute.Manifest {
  const icons = ([192, 512] as const).flatMap((s) =>
    (["any", "maskable"] as const).map((purpose) => ({
      src: `/home-icon/${s}`,
      sizes: `${s}x${s}`,
      type: "image/png",
      purpose,
    })),
  );
  return {
    name: "War Room",
    short_name: "War Room",
    description: "A window into how the Factory is built and how it runs.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: THEMES.light.canvas,
    theme_color: THEMES.light.canvas,
    icons,
  };
}
