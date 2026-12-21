import { expect, it } from "vitest";

import { rowClickOpens } from "./rowClick";

const cell = { closest: () => null };
const button = { closest: (selector: string) => (selector.includes("button") ? {} : null) };
const row = (holds: boolean) => ({ contains: () => holds });
const click = { metaKey: false, ctrlKey: false, shiftKey: false };

it("opens the row on a plain click in a cell", () => {
  expect(rowClickOpens({ ...click, target: cell, currentTarget: row(true) })).toBe(true);
});

it("leaves a click on a control in the row, or a modified click, to the browser", () => {
  expect(rowClickOpens({ ...click, target: button, currentTarget: row(true) })).toBe(false);
  expect(rowClickOpens({ ...click, metaKey: true, target: cell, currentTarget: row(true) })).toBe(
    false,
  );
});

it("ignores a click in a menu or dialog the row opened in a portal", () => {
  expect(rowClickOpens({ ...click, target: cell, currentTarget: row(false) })).toBe(false);
});
