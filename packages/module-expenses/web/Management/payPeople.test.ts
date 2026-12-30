import { expect, it } from "vitest";

import { payBank } from "./payPeople";

it("tells bank details the caller may not see from ones nobody saved", () => {
  expect(payBank(null)).toBeUndefined();
  expect(payBank({ account: null })).toBeNull();
  expect(payBank({ account: { sortCode: "201575", accountNumber: "12345678" } })).toContain(
    "20-15-75",
  );
});
