import { expect, test } from "#test/support";

import { holdingRecordType } from "./holdingRecordType";

test("starts Hand out without a condition, so nobody records one unseen", ({ orm }) => {
  const field = holdingRecordType(orm).port?.fields.find(({ name }) => name === "conditionOut");
  expect(field).toMatchObject({ required: true });
  expect(field?.default).toBeUndefined();
});
