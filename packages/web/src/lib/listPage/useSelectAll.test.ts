import { expect, it, vi } from "vitest";

import { selectAllOf } from "./useSelectAll";

const ids = (count: number) => Array.from({ length: count }, (_, index) => `id${index}`);

it("offers every matching row when there are at most 500", () => {
  const select = vi.fn();
  const offer = selectAllOf(ids(120), true, new Set(ids(50)), select);

  expect(offer).toMatchObject({ count: 120, capped: false, isSelected: false });
  offer!.onSelect();
  expect(select).toHaveBeenCalledWith(new Set(ids(120)));
});

it("offers the first 500 when the list matches more", () => {
  expect(selectAllOf(ids(501), true, new Set(), vi.fn())).toMatchObject({
    count: 500,
    capped: true,
  });
});

it("reads as selected once the selection is every matching row", () => {
  expect(selectAllOf(ids(120), true, new Set(ids(120)), vi.fn())?.isSelected).toBe(true);
});

it("stays while selected after the page is no longer fully selected", () => {
  expect(selectAllOf(ids(3), false, new Set(ids(3)), vi.fn())?.isSelected).toBe(true);
  expect(selectAllOf(ids(3), false, new Set(ids(2)), vi.fn())).toBeUndefined();
});
