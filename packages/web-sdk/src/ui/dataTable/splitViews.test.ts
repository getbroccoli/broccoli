import { expect, it } from "vitest";

import { splitViews } from "./splitViews";

it("shows all five views when they fit", () => {
  const views = [
    { slug: "all" },
    { slug: "planned" },
    { slug: "mine" },
    { slug: "done" },
    { slug: "blocked" },
  ];

  const split = splitViews(views, "blocked");

  expect(split).toEqual({ shown: views, more: [], activeInMore: false });
});

it("keeps the first four of six views shown and puts the rest in More in order", () => {
  const shown = [{ slug: "all" }, { slug: "planned" }, { slug: "mine" }, { slug: "done" }];
  const more = [{ slug: "open" }, { slug: "blocked" }];

  const split = splitViews([...shown, ...more], "all");

  expect(split.shown).toEqual(shown);
  expect(split.more).toEqual(more);
});

it.each([
  { activeSlug: "all", activeInMore: false },
  { activeSlug: "planned", activeInMore: true },
  { activeSlug: "missing", activeInMore: false },
])("sets activeInMore to $activeInMore for $activeSlug", ({ activeSlug, activeInMore }) => {
  const views = [{ slug: "all" }, { slug: "planned" }, { slug: "mine" }];

  const split = splitViews(views, activeSlug, 2);

  expect(split.activeInMore).toBe(activeInMore);
});
