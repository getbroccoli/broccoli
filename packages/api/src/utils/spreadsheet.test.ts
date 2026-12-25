import { expect, it } from "vitest";

import { csvTextOf } from "@getbroccoli/sdk/csv";

import { readSpreadsheet } from ".";

it("reads an exported CSV back as the text it was made from", async () => {
  const rows = [
    ["Name", "Phone", "Balance", "Notes"],
    ["=1+1", "+44-20-7946-0958", "-5", "- Bring a laptop"],
    ["@home", "+44 20 7946 0958", "3", "'quoted' by Avery"],
    ["'=1+1", "''-5", "＝1+1", "'@home' team"],
  ];

  expect(await readSpreadsheet(Buffer.from(csvTextOf(rows)))).toEqual([{ name: null, rows }]);
});

it("reads a CSV cell written as quoted formula text as that text", async () => {
  const csv = Buffer.from('Serial number\n"=""00123"""');

  expect(await readSpreadsheet(csv)).toEqual([
    { name: null, rows: [["Serial number"], ["00123"]] },
  ]);
});
