import { expect, test } from "vitest";

import { usableClaims } from "./exportProblems";
import { sampleClaim } from "./exportSamples";

const TO_PAY = sampleClaim({ id: "to-pay" });
const PAID = sampleClaim({ id: "paid", status: "paid" });

test("keeps paid claims in a file for the accounts", () => {
  expect(usableClaims([TO_PAY, PAID], { paid: true, currency: "GBP" })).toEqual({
    usable: [TO_PAY, PAID],
    problems: [],
  });
});

test("stops a file that would pay a claim again", () => {
  expect(usableClaims([TO_PAY, PAID], { paid: false, currency: "GBP" })).toEqual({
    usable: [TO_PAY],
    problems: [{ message: "“Client visit” is already paid.", recordIds: ["paid"], blocks: true }],
  });
});

test("stops at claims nobody approved and in another currency, with a reason for each", () => {
  const claims = [
    sampleClaim({ id: "waiting", status: "submitted" }),
    sampleClaim({ id: "waiting-2", status: "submitted" }),
    sampleClaim({ id: "closed", status: "closed" }),
    sampleClaim({ id: "euros", currency: "EUR" }),
  ];

  expect(usableClaims(claims, { paid: true, currency: "GBP" })).toEqual({
    usable: [],
    problems: [
      {
        message: "2 claims are still waiting for approval.",
        recordIds: ["waiting", "waiting-2"],
        blocks: true,
      },
      {
        message: "“Client visit” is closed with nothing to pay.",
        recordIds: ["closed"],
        blocks: true,
      },
      {
        message: "“Client visit” is not in GBP, the only currency this file takes.",
        recordIds: ["euros"],
        blocks: true,
      },
    ],
  });
});
