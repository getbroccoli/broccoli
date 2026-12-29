import { expect, test } from "vitest";

import { brightPayAdditions } from "./brightPayAdditions";
import { OLIVER, PRIYA, sampleClaim, sampleLine } from "./exportSamples";

test("adds each person's claims up into one row, with the taxable part apart", () => {
  const claims = [
    sampleClaim({ lines: [sampleLine({ amountMinor: 5500n, taxableMinor: 1000n })] }),
    sampleClaim({ lines: [sampleLine({ amountMinor: 1050n })] }),
    sampleClaim({
      person: PRIYA,
      lines: [sampleLine({ amountMinor: 2000n, taxableMinor: 2000n })],
    }),
  ];

  expect(brightPayAdditions(claims, new Map([[OLIVER.id, "0042"]]))).toEqual({
    rows: [
      {
        "Employee first name": "Oliver",
        "Employee surname": "Bennett",
        "Employee works number": "0042",
        "Addition 1 - Description": "Expenses",
        "Addition 1 - Amount": "55.50",
        "Addition 2 - Description": "Expenses above HMRC rates, taxable",
        "Addition 2 - Amount": "10.00",
      },
      {
        "Employee first name": "Priya",
        "Employee surname": "Shah",
        "Employee works number": null,
        "Addition 1 - Description": "",
        "Addition 1 - Amount": "",
        "Addition 2 - Description": "Expenses above HMRC rates, taxable",
        "Addition 2 - Amount": "20.00",
      },
    ],
    problems: [
      {
        message:
          "Priya Shah has no payroll number you can see. Add it on their People page, or download anyway.",
        blocks: false,
      },
    ],
  });
});
