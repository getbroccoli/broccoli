import { expect, it } from "vitest";
import { parsePageSpec } from "./index";

it("parses a page containing the viewer's task list", () => {
  const tasks = { type: "TaskList", props: {} };
  expect(parsePageSpec({ root: "tasks", elements: { tasks } }, { kind: "process" })).toEqual({
    spec: { root: "tasks", elements: { tasks: { ...tasks, children: [] } } },
    problem: null,
  });
});

it("refuses unknown task list props", () => {
  const tasks = { type: "TaskList", props: { assignee: "someone-else" } };
  expect(parsePageSpec({ root: "tasks", elements: { tasks } }, { kind: "process" })).toEqual({
    spec: null,
    problem: "element tasks has invalid props.",
  });
});
