import { expect, test } from "#test/support";

import { holdingRecordType } from "./holdingRecordType";

test("Hand out starts without a condition and asks for none", ({ orm }) => {
  const field = holdingRecordType(orm).port?.fields.find(({ name }) => name === "conditionOut");
  expect(field?.required).toBeFalsy();
  expect(field?.default).toBeUndefined();
});
