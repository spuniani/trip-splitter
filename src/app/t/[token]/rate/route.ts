import { rateQuerySchema } from "@/lib/validation";
import { getMarketRate } from "@/server/rates";
import { findTrip } from "@/server/trips";

/** The market rate for the expense form's live preview. */
export async function GET(request: Request, { params }: RouteContext<"/t/[token]/rate">) {
  const trip = await findTrip((await params).token);
  if (!trip) return Response.json({ error: "Not found" }, { status: 404 });
  const query = rateQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!query.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const rate = await getMarketRate(query.data.currency, trip.homeCurrency, query.data.date);
  return Response.json(rate, { headers: { "Cache-Control": "private, no-store" } });
}
