import { expect, it } from "vitest";

import { isTellingSerialNumber } from "./serialNumber";

it.each([
  ["C02XG123", true],
  ["000071", true],
  ["n/a", false],
  ["-", false],
  ["000", false],
])("tells an asset by serial number %s: %s", (serialNumber, telling) => {
  expect(isTellingSerialNumber(serialNumber)).toBe(telling);
});
