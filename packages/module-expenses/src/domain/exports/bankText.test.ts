import { expect, test } from "vitest";

import { bankText } from "./bankText";

test.for([
  ["Zoë O’Brien", "ZOE O BRIEN"],
  ["Søren Łukasz Groß", "SOREN LUKASZ GROSS"],
  ["Smith, Jones & Co. (UK) Ltd", "SMITH JONES & CO."],
  ["李雷", ""],
] as const)("writes %s as banks take it", ([text, expected]) => {
  expect(bankText(text)).toBe(expected);
});
