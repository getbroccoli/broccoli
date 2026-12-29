import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { afterEach, expect, it, vi } from "vitest";

import { sampleXlsxFile, xlsxFileWithDistantCell } from "#test/support";

import { parseXlsx } from ".";

afterEach(() => vi.unstubAllEnvs());

it("trims text and reads numbers and booleans as strings", async () => {
  const bytes = sampleXlsxFile({
    sheets: [{ name: "Staff", rows: [[" Avery & Robin ", 42, true, false]] }],
  });

  expect(await parseXlsx(bytes)).toEqual([
    { name: "Staff", rows: [["Avery & Robin", "42", "TRUE", "FALSE"]] },
  ]);
});

it.each(["UTC", "America/Los_Angeles", "Pacific/Kiritimati"])(
  "reads date cells as ISO calendar dates in %s",
  async (timezone) => {
    vi.stubEnv("TZ", timezone);
    const bytes = sampleXlsxFile({ sheets: [{ name: "Staff", rows: [[{ date: "2024-03-01" }]] }] });

    expect(await parseXlsx(bytes)).toEqual([{ name: "Staff", rows: [["2024-03-01"]] }]);
  },
);

it.each(["UTC", "America/Los_Angeles", "Pacific/Kiritimati"])(
  "drops the time of day without shifting the date in %s",
  async (timezone) => {
    vi.stubEnv("TZ", timezone);
    const bytes = sampleXlsxFile({
      sheets: [{ name: "Staff", rows: [[{ date: "2024-03-01T23:30:00Z" }]] }],
    });

    expect(await parseXlsx(bytes)).toEqual([{ name: "Staff", rows: [["2024-03-01"]] }]);
  },
);

it.each([
  [1000, "[$€-2]\\ #,##0.00", "€1000"],
  [1299.5, "#,##0.00\\ [$€-407]", "€1299.5"],
  [-20, '_-"£"* #,##0.00_-;\\-"£"* #,##0.00_-', "£-20"],
  [80, "[$SEK]\\ #,##0", "SEK80"],
  [80, "\\$#,##0", "$80"],
  [80, "#,##0.00[$ €]", "€80"],
  [80, "[$(EUR)] 0", "EUR80"],
  [80, "[$US$-409]0", "US$80"],
  [80, "[$kr-41D] 0", "80"],
  [80, "_-* #,##0.00\\ _€_-", "80"],
  [80, '"￥"0', "¥80"],
  [-2.5e-17, '"£"0.00', "-2.5e-17"],
  [80, "[$Fr.-807] 0", "80"],
  [1, "00000", "00001"],
  [1234567, "00000", "1234567"],
  [80, '#,##0 "EUR"', "EUR80"],
  [12, '0 "kg"', "12"],
  [12, '0 "PCS"', "12"],
  [12, "[$-809]#,##0.00", "12"],
  [46083, "dd/mm/yyyy", "2026-03-02"],
  [46083, "[$-F800]dddd, mmmm dd, yyyy", "2026-03-02"],
])("reads %d formatted %s as %s", async (number, format, text) => {
  const bytes = sampleXlsxFile({ sheets: [{ name: "Assets", rows: [[{ number, format }]] }] });

  expect(await parseXlsx(bytes)).toEqual([{ name: "Assets", rows: [[text]] }]);
});

it.each([
  ["the same prefix", () => '<c a="1">'],
  ["a prefix each", (index: number) => `<p${index}:c a="1">`],
])("refuses a sheet of unclosed cells with %s quickly", async (_case, cell) => {
  const bytes = sampleXlsxFile({
    sheets: [
      { name: "Assets", rows: [[{ number: 5, format: "[$€-2]0" }]] },
      {
        name: "Hostile",
        xml: `<worksheet><sheetData>${Array.from({ length: 50_000 }, (_, index) => cell(index)).join("")}`,
      },
    ],
  });

  expect(await parseXlsx(bytes, 5_000)).toBeNull();
});

it("reads an empty cell with a currency format as empty", async () => {
  const bytes = sampleXlsxFile({
    sheets: [
      { name: "Assets", rows: [[{ number: 5, format: "[$€-2]0" }]] },
      {
        name: "Formatted",
        xml: '<worksheet><sheetData><row r="1"><c r="A1" s="2"></c><c r="B1" s="2" t="n"><v>7</v></c></row></sheetData></worksheet>',
      },
    ],
  });

  expect(await parseXlsx(bytes)).toEqual([
    { name: "Assets", rows: [["€5"]] },
    { name: "Formatted", rows: [["", "€7"]] },
  ]);
});

it("reads a calculated number without its rounding noise", async () => {
  const bytes = sampleXlsxFile({
    sheets: [{ name: "Assets", rows: [[{ formula: "A1*1.2", value: 1234.5 * 1.2 }]] }],
  });

  expect(await parseXlsx(bytes)).toEqual([{ name: "Assets", rows: [["1481.4"]] }]);
});

it("reads a formula's saved value without evaluating it", async () => {
  const bytes = sampleXlsxFile({
    sheets: [
      {
        name: "Staff",
        rows: [[{ formula: 'LOWER("AVERY@EXAMPLE.COM")', value: "avery@example.com" }]],
      },
    ],
  });

  expect(await parseXlsx(bytes)).toEqual([{ name: "Staff", rows: [["avery@example.com"]] }]);
});

it("reads a formula without a saved value as an empty cell", async () => {
  const bytes = sampleXlsxFile({
    sheets: [{ name: "Staff", rows: [["Avery", { formula: "1+1" }, "Stone"]] }],
  });

  expect(await parseXlsx(bytes)).toEqual([{ name: "Staff", rows: [["Avery", "", "Stone"]] }]);
});

it("reads a formula error as an empty cell", async () => {
  const bytes = sampleXlsxFile({
    sheets: [{ name: "Staff", rows: [["Avery", { formula: "NA()", error: "#N/A" }, "Stone"]] }],
  });

  expect(await parseXlsx(bytes)).toEqual([{ name: "Staff", rows: [["Avery", "", "Stone"]] }]);
});

it("skips hidden and very hidden sheets while keeping visible sheets in workbook order", async () => {
  const bytes = sampleXlsxFile({
    sheets: [
      { name: "Staff", rows: [["Avery"]] },
      { name: "Leavers", hidden: "hidden", rows: [["Robin"]] },
      { name: "Contractors", rows: [["Sam"]] },
      { name: "Archive", hidden: "veryHidden", rows: [["Casey"]] },
    ],
  });

  expect(await parseXlsx(bytes)).toEqual([
    { name: "Staff", rows: [["Avery"]] },
    { name: "Contractors", rows: [["Sam"]] },
  ]);
});

it("drops rows without any value", async () => {
  const bytes = sampleXlsxFile({
    sheets: [{ name: "Staff", rows: [[null], [" "], ["Avery"], [], ["Robin"]] }],
  });

  expect(await parseXlsx(bytes)).toEqual([{ name: "Staff", rows: [["Avery"], ["Robin"]] }]);
});

it("drops sheets without any value", async () => {
  const bytes = sampleXlsxFile({
    sheets: [
      { name: "Empty", rows: [] },
      { name: "Blank", rows: [[null], [" "]] },
      { name: "Staff", rows: [["Avery"]] },
    ],
  });

  expect(await parseXlsx(bytes)).toEqual([{ name: "Staff", rows: [["Avery"]] }]);
});

it("returns null when reading a value far out runs out of memory", async () => {
  const bytes = xlsxFileWithDistantCell();

  expect(await parseXlsx(bytes)).toBeNull();
}, 45_000);

it("reads a workbook after the previous worker could not start", async () => {
  // A failed recovery must not leave the other tests with a rejected queue.
  vi.resetModules();
  const { parseXlsx: readWorkbook } = await import(".");
  const detached = new Uint8Array(1);
  structuredClone(detached, { transfer: [detached.buffer] });
  const bytes = sampleXlsxFile({ sheets: [{ name: "Staff", rows: [["Avery"]] }] });
  await readWorkbook(detached).catch(() => null);

  const sheets = await readWorkbook(bytes);

  expect(sheets).toEqual([{ name: "Staff", rows: [["Avery"]] }]);
});

it("returns null for a date out of range", async () => {
  const bytes = sampleXlsxFile({
    sheets: [
      { name: "Staff", xml: worksheet('<row r="1"><c r="A1" s="1"><v>1e308</v></c></row>') },
    ],
  });

  expect(await parseXlsx(bytes)).toBeNull();
});

it("returns null when reading takes longer than the timeout", async () => {
  const bytes = sampleXlsxFile({ sheets: [{ name: "Staff", rows: [["Avery"]] }] });

  expect(await parseXlsx(bytes, 1)).toBeNull();
});

it("allows a self-closing styled cell at the worksheet's farthest position", async () => {
  const bytes = sampleXlsxFile({
    sheets: [
      {
        name: "Staff",
        xml: '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>42</v></c></row><row r="1048576"><c r="XFD1048576" s="1"/></row></sheetData></worksheet>',
      },
    ],
  });

  expect(await parseXlsx(bytes)).toEqual([{ name: "Staff", rows: [["42"]] }]);
});

it("returns null for more than 64 MB of unpacked contents", async () => {
  const workbook = sampleXlsxFile({ sheets: [{ name: "Staff", rows: [["Avery"]] }] });
  const bytes = zipSync(
    { ...unzipSync(workbook), "padding.bin": new Uint8Array(64 * 1024 * 1024 + 1) },
    { level: 1 },
  );

  expect(await parseXlsx(bytes)).toBeNull();
}, 45_000);

it("returns null for bytes that are not a ZIP", async () => {
  expect(await parseXlsx(Buffer.from("Name,Email"))).toBeNull();
});

it("returns null for a ZIP without a workbook", async () => {
  const bytes = zipSync({ "staff.txt": strToU8("Avery") });

  expect(await parseXlsx(bytes)).toBeNull();
});

it("returns null for an entry that declares more than 64 MB", async () => {
  const bytes = sampleXlsxFile({ sheets: [{ name: "Staff", rows: [["Avery"]] }] });
  // The first local header's uncompressed size, 22 bytes in.
  new DataView(bytes.buffer, bytes.byteOffset).setUint32(22, 64 * 1024 * 1024 + 1, true);

  expect(await parseXlsx(bytes)).toBeNull();
});

it.each([
  [
    "a comment listing a sheet",
    (xml: string) => xml.replace("<sheets>", '<sheets><!-- <sheet name="Unused"/> -->'),
  ],
  ["an encoded state", (xml: string) => xml.replace('state="hidden"', 'state="hidd&#101;n"')],
  ["a name holding >", (xml: string) => xml.replace('name="Leavers"', 'name="Leavers &gt; 2024"')],
])("skips the hidden sheet in a workbook with %s", async (_, edit) => {
  const bytes = withWorkbookXml(
    sampleXlsxFile({
      sheets: [
        { name: "Staff", rows: [["Avery"]] },
        { name: "Leavers", hidden: "hidden", rows: [["Robin"]] },
        { name: "Contractors", rows: [["Sam"]] },
      ],
    }),
    edit,
  );

  expect(await parseXlsx(bytes)).toEqual([
    { name: "Staff", rows: [["Avery"]] },
    { name: "Contractors", rows: [["Sam"]] },
  ]);
});

it("keeps hidden-sheet positions when the workbook lists a sheet without a name", async () => {
  const bytes = withWorkbookXml(
    sampleXlsxFile({
      sheets: [
        { name: "Staff", rows: [["Avery"]] },
        { name: "Leavers", hidden: "hidden", rows: [["Robin"]] },
        { name: "Contractors", rows: [["Sam"]] },
      ],
    }),
    (xml) => xml.replace("<sheets>", '<sheets><sheet name="" sheetId="9" r:id="rId9"/>'),
  );

  expect(await parseXlsx(bytes)).toEqual([
    { name: "Staff", rows: [["Avery"]] },
    { name: "Contractors", rows: [["Sam"]] },
  ]);
});

it("reads the worksheets of a workbook that also has a chart sheet", async () => {
  const entries = unzipSync(sampleXlsxFile({ sheets: [{ name: "Staff", rows: [["Avery"]] }] }));
  const edit = (name: string, find: string, insert: string) => {
    entries[name] = strToU8(strFromU8(entries[name]!).replace(find, insert + find));
  };
  edit("xl/workbook.xml", "</sheets>", '<sheet name="Chart1" sheetId="9" r:id="rId99"/>');
  edit(
    "xl/_rels/workbook.xml.rels",
    "</Relationships>",
    '<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chartsheet" Target="chartsheets/sheet1.xml"/>',
  );
  entries["xl/chartsheets/sheet1.xml"] = strToU8(
    '<chartsheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>',
  );

  expect(await parseXlsx(zipSync(entries))).toEqual([{ name: "Staff", rows: [["Avery"]] }]);
});

function worksheet(rows: string): string {
  return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
}

function withWorkbookXml(bytes: Uint8Array, edit: (xml: string) => string): Uint8Array {
  const entries = unzipSync(bytes);
  entries["xl/workbook.xml"] = strToU8(edit(strFromU8(entries["xl/workbook.xml"]!)));
  return zipSync(entries);
}
