import { expect, test } from "vitest";
import { changedModules } from "./changedModules";

const example = { module: "acme.example", digest: "first" };
const edited = { ...example, digest: "second" };
const notes = { module: "acme.notes", digest: "third" };

test("a package with the live digest is unchanged", () => {
  expect(changedModules([example], [{ ...example }])).toEqual([]);
});

test("a changed digest identifies its module", () => {
  expect(changedModules([example], [edited])).toEqual([example.module]);
});

test("a new module and an edited module both count", () => {
  expect(changedModules([example], [notes, edited]).toSorted()).toEqual([
    example.module,
    notes.module,
  ]);
});

test("removing a live package counts as changing its module", () => {
  expect(changedModules([example], [])).toEqual([example.module]);
});
