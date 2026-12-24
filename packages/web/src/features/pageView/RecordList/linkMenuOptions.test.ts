import { expect, it } from "vitest";

import { NO_RECORD_OPTION, recordOptionValueOf } from "../recordOptionValue";
import { activeLinkOptionOf, linkMenuOptionsOf, NO_ACTIVE_LINK_OPTION } from "./linkMenuOptions";

it("puts the clear option first for an optional link", () => {
  const options = linkMenuOptionsOf([{ id: "record-1" }], false);

  expect(options).toEqual([
    { value: NO_RECORD_OPTION, recordId: null },
    { value: recordOptionValueOf("record-1"), recordId: "record-1" },
  ]);
});

it("leaves the clear option out of a required link", () => {
  const options = linkMenuOptionsOf([{ id: "record-1" }], true);

  expect(options).toEqual([{ value: recordOptionValueOf("record-1"), recordId: "record-1" }]);
});

it("keeps a record whose id is none apart from the clear option", () => {
  const options = linkMenuOptionsOf([{ id: "none" }], false);

  expect(options[0]?.value).toBe(NO_RECORD_OPTION);
  expect(options[1]).toEqual({ value: recordOptionValueOf("none"), recordId: "none" });
  expect(options[0]?.value).not.toBe(options[1]?.value);
});

it("keeps a record id with trailing spaces apart from its trimmed id and the clear option", () => {
  const trimmed = recordOptionValueOf("rack");
  const spaced = recordOptionValueOf("rack ");

  expect(trimmed).not.toBe(spaced);
  expect(trimmed).not.toBe(NO_RECORD_OPTION);
  expect(spaced).not.toBe(NO_RECORD_OPTION);
});

it("picks the highlighted option when it is in the menu", () => {
  const options = linkMenuOptionsOf([{ id: "record-1" }, { id: "record-2" }], false);
  const highlighted = options[2]!.value;

  expect(activeLinkOptionOf(options, highlighted, false)).toBe(highlighted);
});

it("picks the first record while typing rather than the clear option", () => {
  const options = linkMenuOptionsOf([{ id: "record-1" }, { id: "record-2" }], false);

  expect(activeLinkOptionOf(options, null, true)).toBe(recordOptionValueOf("record-1"));
});

it("has no active option while typing when there are no records", () => {
  const options = linkMenuOptionsOf([], false);

  expect(activeLinkOptionOf(options, null, true)).toBe(NO_ACTIVE_LINK_OPTION);
});

it("picks the clear option first when not typing", () => {
  const options = linkMenuOptionsOf([{ id: "record-1" }], false);

  expect(activeLinkOptionOf(options, null, false)).toBe(NO_RECORD_OPTION);
});
