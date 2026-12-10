import { expect, it } from "vitest";

import { collectProblems, moduleProblem } from "./moduleProblems";

it("refuses at a needed step with the problems found so far and its own", () => {
  const problems = collectProblems();
  problems.check(() => {
    throw moduleProblem("acme.fleet", "first problem");
  });

  expect(() =>
    problems.need(() => {
      throw moduleProblem("acme.fleet", "second problem");
    }),
  ).toThrow(new Error("Module acme.fleet: first problem.\nModule acme.fleet: second problem."));
});

it("lets an error that is not a definition problem through at once", () => {
  const problems = collectProblems();

  expect(() =>
    problems.check(() => {
      throw new TypeError("Cannot read properties of undefined");
    }),
  ).toThrow(new TypeError("Cannot read properties of undefined"));
});
