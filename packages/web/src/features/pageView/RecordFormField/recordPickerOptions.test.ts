import { expect, it } from "vitest";

import { NO_RECORD_OPTION, recordOptionValueOf } from "../recordOptionValue";
import { recordPickerOptions } from "./recordPickerOptions";

it("keeps a closed link selected when the open records omit it", () => {
  const { records, active } = recordPickerOptions([other], current);

  expect(records).toEqual([linked, other]);
  expect(active).toBe(recordOptionValueOf(linked.id));
});

it("keeps a link beyond the first 50 selected", () => {
  const page = Array.from({ length: 50 }, (_, i) => ({ id: String(i), title: String(i) }));

  const { records, active } = recordPickerOptions(page, current);

  expect(records[0]).toEqual(linked);
  expect(active).toBe(recordOptionValueOf(linked.id));
});

it("moves the current link to the top without repeating it", () => {
  expect(recordPickerOptions([other, linked], current).records).toEqual([linked, other]);
});

it("leaves no row selected until the current link has a readable title", () => {
  const { active, records } = recordPickerOptions([other], { ...current, title: undefined });

  expect([NO_RECORD_OPTION, ...records.map(({ id }) => recordOptionValueOf(id))]).not.toContain(
    active,
  );
});

it("offers only search matches while typing", () => {
  const { records, active } = recordPickerOptions([other], { ...current, typing: true });

  expect(records).toEqual([other]);
  expect(active).toBe(recordOptionValueOf(other.id));
});

const linked = { id: "linked", title: "Linked" };
const other = { id: "other", title: "Other" };
const current = { value: linked.id, title: linked.title, typing: false, highlighted: null };
