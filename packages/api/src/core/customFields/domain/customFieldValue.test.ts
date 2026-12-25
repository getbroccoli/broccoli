import { expect, it } from "vitest";

import type { CustomField } from "./customField";
import { parseCustomFieldValue } from "./customFieldValue";

it("names the limit when it refuses a text that is too long", () => {
  expect(parseCustomFieldValue({ type: "text" } as CustomField, "a".repeat(1001))).toEqual({
    code: "too_long",
    message: "Use at most 1000 characters.",
  });
});
