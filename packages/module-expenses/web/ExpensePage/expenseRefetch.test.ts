import { expect, it } from "vitest";

import {
  newValues,
  type TouchedField,
  valuesAfterSettledSave,
  valuesOnServer,
} from "./expenseValues";

it("takes the server values once a pending save lands", () => {
  const local = { ...newValues("2026-12-10"), merchant: " Pret " };
  const baseline = { ...newValues("2026-12-10"), merchant: "" };
  const server = { ...newValues("2026-12-10"), merchant: "Pret" };
  const pendingSave = { ...newValues("2026-12-10"), merchant: " Pret " };

  const result = valuesOnServer(
    local,
    new Set<TouchedField>(["merchant"]),
    baseline,
    server,
    pendingSave,
  );

  expect(result.values).toEqual(server);
  expect(result.values.merchant).toBe("Pret");
  expect(result.touched.size).toBe(0);
  expect(result.dirty).toBe(false);
});

it("takes the server values when local matches the baseline", () => {
  const local = newValues("2026-12-10");
  const baseline = newValues("2026-12-10");
  const server = { ...newValues("2026-12-08"), merchant: "Pret" };

  const result = valuesOnServer(local, new Set<TouchedField>(), baseline, server, null);

  expect(result.values).toEqual(server);
  expect(result.touched.size).toBe(0);
  expect(result.dirty).toBe(false);
});

it("keeps a touched field and reports a clean merge", () => {
  const baseline = { ...newValues("2026-12-10"), merchant: "" };
  const local = { ...newValues("2026-12-10"), merchant: "Pret" };
  const server = { ...newValues("2026-12-10"), merchant: "Pret" };

  const result = valuesOnServer(local, new Set<TouchedField>(["merchant"]), baseline, server, null);

  expect(result.values.merchant).toBe("Pret");
  expect(result.dirty).toBe(false);
});

it("takes an untouched field from the server and is clean when the merge matches it", () => {
  const baseline = { ...newValues("2026-12-10"), merchant: "" };
  const local = { ...newValues("2026-12-10"), merchant: "Pret" };
  const server = { ...newValues("2026-12-08"), merchant: "Pret" };

  const result = valuesOnServer(local, new Set<TouchedField>(["merchant"]), baseline, server, null);

  expect(result.values.spendDate).toBe("2026-12-08");
  expect(result.values.merchant).toBe("Pret");
  expect(result.dirty).toBe(false);
});

it("is clean when a touched merchant equals the server in valuesOf key order", () => {
  const baseline = { ...newValues("2026-12-10"), merchant: "" };
  const local = { ...newValues("2026-12-10"), merchant: "Pret" };
  const server = {
    merchant: "Pret",
    spendDate: "2026-12-10",
    description: "",
    people: "1",
    split: false,
    foreign: null,
    lines: newValues("2026-12-10").lines,
  };

  const result = valuesOnServer(local, new Set<TouchedField>(["merchant"]), baseline, server, null);

  expect(result.dirty).toBe(false);
  expect(JSON.stringify(result.values)).toBe(JSON.stringify(server));
});

it("takes the server values after a settled save even when they match the baseline", () => {
  const server = newValues("2026-12-10");
  const line = server.lines[0];
  if (!line) throw new Error("missing line");
  server.lines = [{ ...line, amount: "11.40" }];

  const result = valuesAfterSettledSave(server);

  expect(result.values).toEqual(server);
  expect(result.dirty).toBe(false);
  expect(result.touched.size).toBe(0);
});
