# QA: People org chart

A manual check of opening the org chart from People, its opening level, report chips, name links and locked controls, against a development stack.

## Setup

1. Start the stack and create the owner with the demo company as in [QA setup](setup.md); "Demo data" then "Explore the demo" signs you in as the demo company's owner, Oliver Bennett.
2. The demo has no departments: in Settings › Departments add "Engineering" and "Sales", then in each person's panel set Priya Shah, Daniel Okafor and Ravi Kumar to Engineering and Charlotte Evans to Sales. Oliver Bennett keeps none.
3. Open `/people`.
4. The empty, one-person and manager-free charts each need their own data; their sections say how to get it.

## Entry and opening level

- [ ] "Diagram" sits beside the search field, before the Department filter.
- [ ] With the network panel open, opening People sends no `OrgChartPeople` request; pressing Diagram sends one with `first: 10000`.
- [ ] The modal is titled "People · Org chart", 90vw wide and 96vh tall on a desktop screen, and closes with × or Escape, which return focus to Diagram.
- [ ] While the read runs, three skeleton cards fill the chart; no card shows before the last page succeeds.
- [ ] It opens with Oliver Bennett and his direct reports in name order: James Whitfield, Lucy Fraser, Priya Shah and Rachel Doyle. Daniel Okafor and the teams below them stay hidden.
- [ ] Opening a branch lays out the shown cards again; the chart does not refit, and panning and zooming leave the cards where they are.
- [ ] With a search in the toolbar, the table keeps it, and the chart ignores it: it reads everyone the caller may read and shows "All people · table search does not apply". A department filter also stays on the table and the chart ignores it.
- [ ] Closing the chart returns to the same search, department, sort and page.

## Focus, Expand all and Collapse

- [ ] Focus sits in the toolbar and reads "Focus: All" before anyone is focused.
- [ ] Open Focus, type "Dan" and pick Daniel Okafor. The chart shows only his line, Oliver Bennett → Priya Shah → Daniel Okafor, then Daniel's eight direct reports in name order, including future starter Lewis Grant. Daniel is centred at 100%, and Focus reads "Focus: Daniel Okafor".
- [ ] Expand all adds nothing to Daniel's branch, because his reports have no reports. Collapse leaves the line and Daniel with his chip closed, and Daniel stays centred.
- [ ] Clicking Priya Shah's card body focuses her: Oliver Bennett → Priya Shah, then her three direct reports, Charlotte Evans, Daniel Okafor and Ravi Kumar.
- [ ] Expand all adds Isla Murray and Daniel's team, 12 people below Priya. Collapse leaves only Oliver and Priya.
- [ ] Pressing Oliver Bennett's chip on the line focuses Oliver.
- [ ] Choosing All in Focus returns to the opening view, Oliver and his four direct reports, fitted as on open.
- [ ] With no one focused, Expand all shows the whole company and Collapse leaves only Oliver.
- [ ] Clicking a card body focuses that person, while its name opens the person and its chip toggles the team, as the sections above describe.
- [ ] The person panel's Manager picker and Set managers still read "None", not "All".

## Departments

- [ ] On People, note the chip colours of Engineering and Sales. Press Diagram: Priya Shah carries Engineering's chip, in that colour, and Oliver Bennett's card shows none.
- [ ] Open Priya Shah's team with her report chip: Charlotte Evans carries Sales's chip, and Daniel Okafor and Ravi Kumar carry Engineering's, each in the same colour as on People.
- [ ] Focus Priya Shah and pick Engineering in the chart's Department filter: Oliver Bennett and Charlotte Evans dim, Priya Shah, Daniel Okafor and Ravi Kumar stay bright, every line stays drawn and Priya Shah stays centred.
- [ ] The Department filter takes Engineering's colour, as on People.
- [ ] On Charlotte Evans's dimmed card, the chip stays a label and never opens the person, the card body focuses her and her name opens the panel.
- [ ] Reopen Diagram, focus Priya Shah and pick Engineering again: Expand all dims the newly shown cards outside Engineering, and choosing All in Focus keeps Engineering picked, dimming everyone outside it in the opening view.
- [ ] Choosing "All departments" clears the dimming and nothing moves.
- [ ] Closing and reopening starts at "All departments", and the People list's own Department filter still reads "All departments".

## Report chips

- [ ] A manager's name has a chip with the number of direct reports: Oliver 4, Priya 3 and Daniel 8. Someone without reports, such as Emily Clarke, has no chip.
- [ ] The chip counts only direct reports: Priya's chip reads 3 while her branch holds 12 people.
- [ ] Priya's chip reveals Daniel Okafor; Daniel's chip reveals his team, including Emily Clarke and future starter Lewis Grant.
- [ ] A second press on the chip hides that team and leaves other open teams open.
- [ ] The chip is separate from the name: pressing it never opens the person.

## Name links

- [ ] Following a name closes the chart and opens that person's panel over People at `/people/<id>`, as [A person's panel](employee-panel.md) describes.
- [ ] Following Emily Clarke from Daniel's open team opens her panel; closing it returns to People with the same table state.
- [ ] Following the name never opens or closes a team.

## Locked controls

- [ ] Dragging a card does not move it.
- [ ] Dragging from one card to another draws no connection.
- [ ] Pressing Delete or Backspace with a card clicked changes nothing.
- [ ] The controls at the bottom left are zoom in, zoom out and fit; there is no toggle that unlocks the cards.
- [ ] Daniel's eight-report team stays on one row, and the row can be panned at a readable zoom.
- [ ] The network panel shows only queries while the chart is open: opening, expanding, panning, zooming and following make no mutation.
- [ ] No one's History gains a line after all of this.

## Keyboard and screen readers

Run this with a screen reader if the machine has one (VoiceOver, NVDA or Orca); otherwise read the browser's accessibility tree and record the run as such.

- [ ] Keyboard only: Tab to Diagram and press Enter. The modal titled "People · Org chart" opens with focus inside it.
- [ ] Tab through the toolbar and into the chart: Oliver Bennett's card reads "Oliver Bennett, CEO, London, 4 direct reports" with no "reports to", then his name link, then his chip. Each card gives those stops only, and the chart adds nothing else except the zoom controls.
- [ ] Tab to Priya Shah's card: it reads "Priya Shah, CTO, Engineering, Manchester, reports to Oliver Bennett, 3 direct reports". Press Enter: the chart focuses her and centres her card.
- [ ] Tab to Priya Shah's chip and press Enter: it announces expanded and Daniel Okafor shows. Tab into Daniel Okafor's chip, press Enter, then Tab across his eight reports, including Emily Clarke: each card comes into view as it takes focus, and the pane does not drift (its scroll stays 0).
- [ ] Shift+Tab back to Daniel Okafor's chip and press Enter to close his team: the chip announces collapsed and keeps focus. Press Collapse: focus stays on Collapse and the chart shows Priya Shah's closed branch.
- [ ] When a change removes the card that holds keyboard focus, focus moves to the nearest shown card above it and never falls to the page.
- [ ] Press Escape: the chart closes and focus returns to Diagram. Repeat with ×. With the Focus popover open, the first Escape closes only the popover.
- [ ] Open the chart again, Tab to a name link and press Enter: the person's panel opens with focus inside it.

## Empty cases

- [ ] One person: finish a fresh company from [QA setup](setup.md) with nobody added, so the owner is alone. Diagram shows one card, with no chip and no reporting-line hint.
- [ ] People without managers: start a fresh company and add two people without a manager as [QA setup](setup.md#add-employees) shows. The chart shows all three as roots in a wrapped row, none with a chip.
- [ ] As the owner, that chart reads "Set each person’s manager to draw the chart: select people in the People list and use Set manager."
- [ ] Act as one of them as [Act as another employee](act-as.md) shows: the same chart reads "Reporting lines haven’t been set yet. Ask your workspace admin."
- [ ] No readable people: delete every employee as [People directory](directory-page.md#setup) shows. Diagram opens an empty chart with no cards and no reporting-line hint.

## A failed page and Retry

To fail a page, put a local intercepting proxy in front of `/api/graphql`: answer the first `OrgChartPeople` response unchanged but with `hasNextPage: true`, and fail the request that follows it. A company of more than 10,000 people would page the same way.

- [ ] When the second page fails, the chart shows three skeletons until the failure, then "Couldn’t load the org chart" with its detail and "Try again", and no cards, not even the first page's.
- [ ] With the failure removed, "Try again" starts again from the first page, shows the skeletons, and ends with Oliver's opening set.

## Access

- [ ] As the demo's owner, Diagram is there and the chart opens.
- [ ] As an employee who is not an admin, Diagram is there, and the chart shows the same people the directory does with the same panel links and no admin-only control.
- [ ] With the network panel open, focusing sends no request beyond the Focus search itself: choosing a person, Expand all, Collapse and All send none.
- [ ] With the network panel open, choosing a department and clearing it with "All departments" sends no request.
- [ ] Settings › Permissions lists no new permission profile or grant for the chart.
- [ ] Signed out, `/people` redirects to the sign-in page as [Login and the auth gate](login-and-auth-gate.md) shows, and there is no Diagram.

## Desktop and 390 px

- [ ] At 1440 × 900, the chart is still a centred modal 90vw wide and 96vh tall.
- [ ] At 390 × 844, opening Diagram shows the chart as a full-height bottom sheet: no sideways page scroll, the title and × are visible, the toolbar wraps and the zoom controls are reachable.
- [ ] At 1440 px, the opening set fits, each manager sits above their reports with a line between them, and the title and controls are reachable without the page scrolling.
- [ ] At 390 px, the toolbar wraps and Diagram stays reachable next to the search field and Department filter.
- [ ] At 390 px, the modal fits the screen without the page scrolling sideways, and a card's name, job title and location are readable.
- [ ] At 390 px, panning reaches every card of an open team, the zoom controls stay reachable, and following a name opens the panel and closes back to People.
- [ ] At 390 px, the toolbar wraps without sideways page scroll, the Focus picker's popover fits the screen, and a focused card fits at 100%.
- [ ] At 390 px, tapping a card focuses that person, Expand all and Collapse still act on the focused branch, All returns to the opening view, and panning still works.
- [ ] At 390 px, the department chips, the Engineering pick and "All departments" work as at 1440 px: the toolbar wraps without sideways page scroll, the chip fits the card, and the dimming reads on a phone.
