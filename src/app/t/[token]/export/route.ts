import { toCsv } from "@/lib/csv";
import { toDecimal } from "@/lib/money";
import { loadTrip } from "@/server/trips";

export async function GET(_request: Request, { params }: RouteContext<"/t/[token]/export">) {
  const trip = await loadTrip((await params).token);
  if (!trip) return new Response("Not found", { status: 404 });

  const home = trip.homeCurrency;
  const nameOf = (id: string) => trip.members.find((m) => m.id === id)?.name ?? "";
  const rows: (string | number)[][] = [
    [
      "Type",
      "Date",
      "Description",
      "Paid by",
      "Amount",
      "Currency",
      `Rate to ${home}`,
      `Amount (${home})`,
      ...trip.members.map((m) => `${m.name} share (${home})`),
    ],
    ...trip.expenses.map((e) => [
      "Expense",
      e.spentOn,
      e.description,
      nameOf(e.paidBy),
      Number(toDecimal(e.amount, e.currency)),
      e.currency,
      Number(e.rate),
      Number(toDecimal(e.homeAmount, home)),
      ...trip.members.map((m) => {
        const share = e.shares.find((s) => s.memberId === m.id);
        return Number(toDecimal(share?.homeAmount ?? 0, home));
      }),
    ]),
    ...trip.settlements.map((s) => {
      const amount = Number(toDecimal(s.amount, home));
      const description = `Payment to ${nameOf(s.to)}`;
      return ["Payment", "", description, nameOf(s.from), amount, home, 1, amount];
    }),
  ];
  const filename = trip.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "trip";
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
