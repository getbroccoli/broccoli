# QA: word search in record lists

A manual check that a record list searches the title and fields marked `searchable` for every word, keeps the search in the address, highlights matches and offers a way out when the view hides them. Use the example module's Item lists from [QA: app pages](app-pages.md#setup), with generated demo data only. Check at 1440 and 390 px.

## Setup

Seed an asset page with enough items for paging and grouping, and notes holding search words:

```sql
update example_items set notes = 'Dynamic modules load without restart' where reference = 'I-1';
update example_items set notes = 'See issue 12' where reference = 'I-2';
```

Give the asset page's item list `filterBar: true` and a view with a filter, such as `Open items` with `status` in `planned` and `active`, if the page does not already have one. Keep `All items` as a filter-free view.

## Filter pill, chip and address

- [ ] Typing in `Filter…` shows `Search “…”` first, with the magnifying-glass icon, a second line such as `Reference, notes · every word`, and an `↵` hint. Fields, Choice values and Saved views stay below. The old `Find … in Reference` entry and `Title contains` chip are gone, and there is no second toolbar search box.
- [ ] Pressing Enter or clicking the entry applies the search: the popover closes, a search chip in curly quotes shows first in the chips row, and the rows narrow to every word in title or searchable notes, in any order and any letter case. Search runs on Enter or click, not while typing.
- [ ] Searching `module` finds `Modules`, while `modules` does not find a title or note holding `module`; `%`, `_` and `\` search literally. Search combines with view filters and chips as AND; a new search replaces the old one instead of stacking.
- [ ] The address carries `?q=…`. Reloading, copying the link and using Back/Forward keep the search and chip. Changing the search returns to page one. Clearing the chip with its × removes only the search; `Clear` removes the search with the other chips.
- [ ] The search chip's remove button has an accessible name such as `Remove search “dynamic modules”`. It is first in the chips row and comes back after reload.
- [ ] The pill stays enabled when the chip cap is reached, because search is not a field chip; search still applies over the capped chips.

## Title highlight

- [ ] On desktop and 390 px, matched words in the title column are wrapped in a semantic `<mark>` with the soft brand tint and readable contrast; the `dynamic` and `modules` matches are highlighted separately, case-insensitively, and only in the title column, never in notes or other columns.
- [ ] A screen reader reads the whole title, including the marked words, and the title remains clickable as before.

## Empty state and way out

- [ ] On a filtered view with a search that matches nothing, the table and toolbar stay visible and the table card shows the magnifying glass, `No {records} in {view} match “{query}”` using the lower-cased record type plural and the open view's current name, then `The view’s filters still apply: {filters}.` naming the active chips, such as `Assignee is me` or `Status is any of Planned, Active`.
- [ ] `Search all {records}` is the dark primary button and `Clear search` the outline button. Search all keeps the query, sort, columns and grouping, resets paging, switches to a filter-free view such as `All items`, and keeps the list's base filter (on an asset page, only that asset's items stay). Clear search clears only `q` and keeps the view's filters and chips.
- [ ] On a list with no views, the title omits `in {view}`. With no active filters, the detail line and Search all button are omitted and only Clear search shows.
- [ ] Casting all filters clear with a matching search shows the rows again; with no search, the ordinary `No matches.` and one-line empty states keep their behavior.

## Groups, totals and selection

- [ ] Group the list and search `dynamic modules`: group counts count only searched rows. The footer total counts only searched rows, and the same search works while paging.
- [ ] Tick a row and search something else: the selection clears. Search a set of rows, tick every row on page one and choose `Select all N`: only the searched matches are read and acted on by bulk actions; grouped select all follows the same search.

## Keyboard, phone and People

- [ ] Keyboard: Tab reaches the `Filter…` pill and opens it, typing shows the search entry selected and Enter applies the first entry; Escape closes the popover without applying. The chip, Clear and the empty-state buttons are tabbable with visible focus, and `TableState` keeps its status role.
- [ ] At 390 px: the search chip wraps onto its own line with the filters, the Filter menu opens at the full available width inside the viewport without horizontal scroll, the empty-state buttons wrap and stay reachable, and narrow rows highlight the title too. Nothing scrolls sideways.
- [ ] People is unchanged: its Filter pill still offers `Find “…” in people`, applying it shows the People search chip, and its list, paging and empty states behave as before.
- [ ] Inspect representative API logs for search reads: no search text, titles, descriptions or field values appear in logs; existing request and error logs carry identifiers and outcomes only.
