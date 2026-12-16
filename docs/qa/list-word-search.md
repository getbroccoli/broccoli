# QA: word search in record lists

A manual check that a `filterBar: true` record list searches the title and fields marked `searchable` for every word, keeps the search in the address, highlights matches and offers a way out when the view hides them. Use the example module's Item list at `/all-items` from [QA: app pages](app-pages.md#setup), with generated demo data only. Check at 1440 and 390 px.

## Setup

Seed the Item list with titles and notes holding search words, including one row whose match is only in the notes, so highlighting can be checked:

```sql
update example_items set reference = 'Modules load without restart', notes = 'Dynamic module loading needs a restart', status = 'planned' where reference = 'I-1';
update example_items set reference = 'Setup page for dynamic modules', notes = 'Covers the dynamic setup flow', status = 'planned' where reference = 'I-2';
update example_items set reference = 'Hot reload for dynamic modules', notes = 'Hot reload work', status = 'active' where reference = 'I-3';
update example_items set reference = 'Issue 12 follow-up', notes = 'See issue 12 for details', status = 'done' where reference = 'I-4';
update example_items set reference = 'Notes only row', notes = 'dynamic modules in the notes', status = 'planned' where reference = 'I-5';
```

`/all-items` has `filterBar: true`, an `All items` filter-free view and an `Open items` view filtered to planned and active items.

## Filter pill, chip and address

- [ ] Typing in `Filter…` shows `Search “…”` first, with the magnifying-glass icon, a second line such as `Reference, notes · every word`, and an `↵` hint. Fields, Choice values and Saved views stay below. The old `Find … in Reference` entry and `Title contains` chip are gone, and there is no second toolbar search box.
- [ ] Pressing Enter or clicking the entry applies the search: the popover closes, a search chip in curly quotes shows first in the chips row, and the rows narrow to every word in title or searchable notes, in any order and any letter case. Search runs on Enter or click, not while typing.
- [ ] Searching `module` finds `Modules`, while `modules` does not find a title or note holding `module`; `%`, `_` and `\` search literally. Search combines with view filters and chips as AND; a new search replaces the old one instead of stacking.
- [ ] The address carries `?q=…`. Reloading, copying the link and using Back/Forward keep the search and chip. Changing the search returns to page one. Clearing the chip with its × removes only the search; `Clear` removes the search with the other chips.
- [ ] A list on the same page without `filterBar` (such as the Assets tab on `/all-items`) ignores `?q=` and keeps its rows; only the filter-bar list searches.
- [ ] The search chip's remove button has an accessible name such as `Remove search “dynamic modules”`. It is first in the chips row and comes back after reload.
- [ ] The pill stays enabled when the chip cap is reached, because search is not a field chip; search still applies over the capped chips.

## Title highlight

- [ ] On desktop and 390 px, matched words in the title column are wrapped in a semantic `<mark>` with the soft brand tint and readable contrast: `Setup page for dynamic modules` and `Hot reload for dynamic modules` highlight both words, `Modules load without restart` highlights only `Modules` (`dynamic` is only in its notes), and `Notes only row` has no marks. Matches are case-insensitive and only in the title column, never in notes or other columns.
- [ ] A screen reader reads the whole title, including the marked words, and the title remains clickable as before.

## Empty state and way out

- [ ] On a filtered view with a search that matches nothing, the table and toolbar stay visible and the table card shows the magnifying glass, `No {records} in {view} match “{query}”` using the lower-cased record type plural and the open view's current name, then `The view’s filters still apply: {filters}.` naming the active chips, such as `Assignee is me` or `Status is any of Planned, Active`.
- [ ] `Search all {records}` is the dark primary button and `Clear search` the outline button. Search all keeps the query, sort, columns and grouping, resets paging, switches to a filter-free view such as `All items`, and keeps the list's base filter (on a page with a base filter, such as a project page's list with `filterBar: true`, only that scope's records stay). Clear search clears only `q` and keeps the view's filters and chips.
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
