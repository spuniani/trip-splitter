import { buildManifest } from "@/lib/manifest";

export const dynamic = "force-static";

export function GET() {
  const manifest = buildManifest({ id: "/", name: "Trip Splitter", startUrl: "/" });
  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/manifest+json" },
  });
}
