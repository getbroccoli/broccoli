import { PayloadFailure } from "@getbroccoli/web-sdk/data";
import { expect, test, vi } from "vitest";

import { claimSaved } from "./claimSaved";

const parking = {
  id: "e1",
  kind: "RECEIPT",
  merchant: "NCP Leeds",
  description: null,
  mileage: null,
  warnings: [],
} as const;

test("claims the saved expense alone, under its own name", async () => {
  const claim = vi.fn(() => Promise.resolve());

  expect(await claimSaved(parking, claim)).toEqual({ claimed: true });
  expect(claim).toHaveBeenCalledWith(["e1"], "NCP Leeds");
});

test("cuts a long name to a claim title", async () => {
  const claim = vi.fn(() => Promise.resolve());

  await claimSaved({ ...parking, merchant: "a".repeat(200) }, claim);

  expect(claim).toHaveBeenCalledWith(["e1"], "a".repeat(120));
});

test("does not cut an emoji in half", async () => {
  const claim = vi.fn(() => Promise.resolve());

  await claimSaved({ ...parking, merchant: `${"a".repeat(119)}🍵` }, claim);

  expect(claim).toHaveBeenCalledWith(["e1"], "a".repeat(119));
});

test("does not claim an expense that has a warning", async () => {
  const claim = vi.fn(() => Promise.resolve());

  const outcome = await claimSaved({ ...parking, warnings: [{ text: "No receipt." }] }, claim);

  expect(outcome).toEqual({ claimed: false, reason: "Check the warning, then claim it." });
  expect(claim).not.toHaveBeenCalled();
});

test("gives the reason when the claim is refused", async () => {
  const outcome = await claimSaved(parking, () =>
    Promise.reject(new PayloadFailure({ message: "This expense is already claimed." })),
  );

  expect(outcome).toEqual({ claimed: false, reason: "This expense is already claimed." });
});
