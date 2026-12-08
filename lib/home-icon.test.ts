import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { webManifest, MANIFEST_PATH } from "./manifest";
import { homeIcon, homeIconSource } from "./home-icon";
import { logoSvg } from "./logo";
import { THEMES } from "./tokens";
import { GET as manifestRoute } from "@/app/manifest.webmanifest/route";
import { GET as iconRoute } from "@/app/home-icon/[size]/route";

/** Width and height from a PNG's IHDR chunk. */
async function pngSize(res: Response): Promise<[number, number]> {
  const buf = Buffer.from(await res.arrayBuffer());
  expect(buf.subarray(1, 4).toString()).toBe("PNG");
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

const call = (size: string) => iconRoute(new Request("http://x"), { params: Promise.resolve({ size }) });

describe("home-screen icon", () => {
  it("the manifest names War Room, opens standalone, and lists 192/512 icons for any and maskable", () => {
    const m = webManifest();
    expect(m).toMatchObject({ name: "War Room", short_name: "War Room", display: "standalone", start_url: "/" });
    expect(m.background_color).toBe(THEMES.light.canvas);
    expect(m.icons?.map((i) => `${i.src} ${i.sizes} ${i.purpose}`)).toEqual([
      "/home-icon/192 192x192 any",
      "/home-icon/192 192x192 maskable",
      "/home-icon/512 512x512 any",
      "/home-icon/512 512x512 maskable",
    ]);
  });

  it("serves the manifest as application/manifest+json", async () => {
    const res = manifestRoute();
    expect(res.headers.get("content-type")).toBe("application/manifest+json");
    expect(await res.json()).toEqual(webManifest());
  });

  it.each([
    ["192", 192],
    ["512", 512],
  ])("icon route %s returns a %ipx PNG", async (param, px) => {
    const res = await call(param);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(await pngSize(res)).toEqual([px, px]);
  });

  it("unknown sizes are 404, including the iOS-only 180", async () => {
    for (const s of ["180", "64", "abc", "toString"]) expect((await call(s)).status).toBe(404);
  });

  it("the iOS apple-touch-icon is a 180px PNG from the same helper", async () => {
    expect(await pngSize(homeIcon(180))).toEqual([180, 180]);
    expect(readFileSync(new URL("../app/apple-icon.tsx", import.meta.url), "utf8")).toContain("homeIcon(180)");
  });

  it("every home-screen icon draws logoSvg(\"apple\"), the one logo source", () => {
    expect(Buffer.from(homeIconSource().replace("data:image/svg+xml;base64,", ""), "base64").toString()).toBe(logoSvg("apple"));
    expect(readFileSync(new URL("./home-icon.tsx", import.meta.url), "utf8")).toMatch(/const src = homeIconSource\(\);/);
  });

  it("the layout links the manifest with credentials, so Vercel protection lets the icon load", () => {
    const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
    expect(MANIFEST_PATH).toBe("/manifest.webmanifest");
    expect(layout).toMatch(/<link rel="manifest" href=\{MANIFEST_PATH\} crossOrigin="use-credentials" \/>/);
    expect(layout).toContain('appleWebApp: { title: "War Room"');
  });
});
