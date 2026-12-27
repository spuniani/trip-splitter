import { expect, it } from "vitest";
import { csvCell } from "@/lib/csv";

it("quotes commas and quotes", () => {
  expect(csvCell('Dinner, "fancy"')).toBe('"Dinner, ""fancy"""');
});

it("defuses spreadsheet formulas but keeps negative numbers", () => {
  expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
  expect(csvCell(-5)).toBe("-5");
});
