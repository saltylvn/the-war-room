// War Room logo: the Factory mark (an orange factory, saw-tooth roof and chimney, on an ink tile),
// traced from the Factory's social preview so War Room and the Factory share one mark. One source
// for every icon: app/icon.svg must equal logoSvg("icon") (lib/logo.test.ts fails on drift),
// lib/home-icon.tsx renders logoSvg("apple") for every home-screen icon (app/apple-icon.tsx,
// app/home-icon/[size], the manifest) and the header's Logo component draws logoShape("icon") inline.

/** Factory brand colours (the social preview's tile and accent), fixed in both themes. */
export const FACTORY_INK = "#2f2c25";
export const FACTORY_ORANGE = "#ff8a2a";

type Variant = "icon" | "apple";

/** The factory, in a 64-unit box: three saw-tooth roof bays and a chimney on the right. */
export const FACTORY_PATH = "M15 47V28l10 5.33V28l10 5.33V28l10 5.33V17h4.5v30z";

/**
 * Tile corner radius. The browser-tab icon has rounded corners like the preview; home-screen icons
 * fill the square (iOS and Android crop it themselves). The factory's farthest corner is 22.9 units
 * from the centre, inside the 40% maskable safe zone (25.6).
 */
const RADIUS: Record<Variant, number> = { icon: 13.33, apple: 0 };

/** The mark's shapes, shared by the SVG icons and the header's inline Logo component. */
export function logoShape(variant: Variant) {
  return { radius: RADIUS[variant], tile: FACTORY_INK, factory: { d: FACTORY_PATH, fill: FACTORY_ORANGE } };
}

export function logoSvg(variant: Variant): string {
  const { radius, tile, factory } = logoShape(variant);
  const rx = radius ? ` rx="${radius}"` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<rect width="64" height="64"${rx} fill="${tile}"/>` +
    `<path d="${factory.d}" fill="${factory.fill}"/></svg>`
  );
}
