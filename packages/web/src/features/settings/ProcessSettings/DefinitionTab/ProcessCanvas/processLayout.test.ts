import { expect, it } from "vitest";

import { readDefinition } from "../../definition";
import { APPROVAL_ID, processLayoutOf, START_ID } from "./processLayout";

const step = (key: string, after: unknown[] = []) => ({ key, kind: "task", after, task: {} });
const layoutOf = (steps: unknown[], approval: unknown = null) =>
  processLayoutOf(readDefinition({ trigger: null, steps, approval }));

it("puts steps that can run side by side in one row, below what they wait for", () => {
  const { rowOf } = layoutOf([step("a"), step("b"), step("c", ["a", "b"])]);
  expect(Object.fromEntries(rowOf)).toEqual({ [START_ID]: 0, a: 1, b: 1, c: 2 });
});

it("draws a repeat back to the step it repeats without moving it down", () => {
  const { rowOf, lines } = layoutOf([
    step("check", [{ step: "repair", when: null, again: true }]),
    step("repair", [{ step: "check", when: { result: "failed" } }]),
  ]);
  expect(rowOf.get("check")).toBe(1);
  expect(lines).toEqual([
    { from: START_ID, to: "check", result: null, again: false },
    { from: "repair", to: "check", result: null, again: true },
    { from: "check", to: "repair", result: "failed", again: false },
  ]);
});

it("puts the approval below the steps that decide it", () => {
  const { rowOf, lines } = layoutOf([step("a"), step("b")], { steps: ["a", "b"], needed: 1 });
  expect(rowOf.get(APPROVAL_ID)).toBe(2);
  expect(lines.filter(({ to }) => to === APPROVAL_ID).map(({ from }) => from)).toEqual(["a", "b"]);
});

it("still places steps that wait for each other, so the mistake can be fixed", () => {
  const { rowOf } = layoutOf([step("a", ["b"]), step("b", ["a"])]);
  expect([...rowOf.keys()]).toEqual([START_ID, "a", "b"]);
});
