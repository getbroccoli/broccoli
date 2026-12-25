import { expect, it } from "vitest";

import { csvTextOf } from ".";

it("writes rows with a BOM and a CRLF after every row", () => {
  expect(
    csvTextOf([
      ["a", "b"],
      ["1", "2"],
    ]),
  ).toBe("\uFEFFa,b\r\n1,2\r\n");
});

it("quotes cells with commas, quotes or line breaks and doubles their quotes", () => {
  const rows = [["Notes"], ['Check "seal", then\nrefill'], ["Carriage\rreturn"]];

  expect(csvTextOf(rows)).toBe(
    '\uFEFFNotes\r\n"Check ""seal"", then\nrefill"\r\n"Carriage\rreturn"\r\n',
  );
});

it.each([
  "=1+1",
  "+SUM(A1)",
  "-cmd",
  "@name",
  "- Bring a laptop",
  "\t=1+1",
  "＝1+1",
  "+44-20-7946-0958",
  "'=1+1",
])("writes an apostrophe before %j, which a spreadsheet would run", (cell) => {
  expect(csvTextOf([[cell]])).toBe(`\uFEFF'${cell}\r\n`);
});

it("writes an apostrophe before a line break that hides a formula", () => {
  expect(csvTextOf([["\n=1+1"]])).toBe('\uFEFF"\'\n=1+1"\r\n');
});

it.each(["-5", "-12.50", "+44 (0)20 7946 0958", "+447700900123", "3-4", "a=b", "-"])(
  "writes %j as it is",
  (cell) => {
    expect(csvTextOf([[cell]])).toBe(`\uFEFF${cell}\r\n`);
  },
);

it("writes only the BOM for no rows", () => {
  expect(csvTextOf([])).toBe("\uFEFF");
});

it("keeps Unicode in cells", () => {
  expect(
    csvTextOf([
      ["City", "Name"],
      ["Montréal", "Renée 🥦"],
    ]),
  ).toBe("\uFEFFCity,Name\r\nMontréal,Renée 🥦\r\n");
});
