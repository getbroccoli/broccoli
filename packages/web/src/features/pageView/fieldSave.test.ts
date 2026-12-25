import { expect, it } from "vitest";

import { nextFieldSave, nextFieldSaves, reasonUnder } from "./fieldSave";

it.each([{ type: "saved" }, { type: "refused", reason: "Taken" }, { type: "untracked" }] as const)(
  "a late $type outcome of an older call changes nothing",
  (event) => {
    const saving = { status: "saving", call: 2 } as const;
    expect(nextFieldSave(saving, { ...event, call: 1 })).toEqual(saving);
  },
);

it("undone clears a refusal", () => {
  expect(
    nextFieldSave({ status: "refused", call: 1, reason: "Taken" }, { type: "undone" }),
  ).toEqual({ status: "idle" });
});

it("started always applies", () => {
  expect(nextFieldSave({ status: "saving", call: 1 }, { type: "started", call: 2 })).toEqual({
    status: "saving",
    call: 2,
  });
});

it("untracked returns a saving call to idle", () => {
  expect(nextFieldSave({ status: "saving", call: 1 }, { type: "untracked", call: 1 })).toEqual({
    status: "idle",
  });
});

it("saved returns a saving call to idle", () => {
  expect(nextFieldSave({ status: "saving", call: 1 }, { type: "saved", call: 1 })).toEqual({
    status: "idle",
  });
});

it("keeps another field's refusal when one field saves", () => {
  const saves = new Map([
    ["reference", { status: "refused", call: 1, reason: "Taken" } as const],
    ["points", { status: "saving", call: 1 } as const],
  ]);

  expect(nextFieldSaves(saves, { type: "saved", field: "points", call: 1 })).toEqual(
    new Map([["reference", { status: "refused", call: 1, reason: "Taken" }]]),
  );
});

const refusal = {
  reason: "Check the form.",
  fieldErrors: [
    { field: "status", code: "invalid_value" },
    { field: "reference", code: "taken" },
  ],
};

it("prefers the error naming the field", () => {
  expect(reasonUnder("reference", refusal, (error) => error.code)).toBe("taken");
});

it("falls back to the general reason", () => {
  expect(reasonUnder("points", refusal, (error) => error.code)).toBe("Check the form.");
});
