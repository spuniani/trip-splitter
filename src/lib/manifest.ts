import type { MetadataRoute } from "next";

/** What the phone needs to install the app: a name, icons and where to start. */
export function buildManifest(app: { id: string; name: string; startUrl: string }) {
  return {
    id: app.id,
    name: app.name,
    short_name: app.name,
    start_url: app.startUrl,
    scope: "/",
    display: "standalone",
    background_color: "#2b1a5e",
    theme_color: "#2b1a5e",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  } satisfies MetadataRoute.Manifest;
}
