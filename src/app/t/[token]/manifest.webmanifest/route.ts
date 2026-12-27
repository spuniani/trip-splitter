import { buildManifest } from "@/lib/manifest";
import { findTrip } from "@/server/trips";

/** One per trip, so the home screen icon opens straight to it. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/t/[token]/manifest.webmanifest">,
) {
  const trip = await findTrip((await params).token);
  if (!trip) return new Response("Not found", { status: 404 });
  const manifest = buildManifest({
    // Stays the same if the link is replaced.
    id: `/trip/${trip.id}`,
    name: trip.name,
    startUrl: `/t/${trip.token}`,
  });
  return new Response(JSON.stringify(manifest), {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "private, no-store",
    },
  });
}
