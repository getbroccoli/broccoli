# QA: People org chart

A manual check of opening the org chart from People, its opening level, report chips, name links and locked controls, against a development stack.

## Setup

1. Start the stack and create the owner with the demo company as in [QA setup](setup.md); "Demo data" then "Explore the demo" signs you in as the demo company's owner, Oliver Bennett.
2. The demo has no departments: in Settings › People › Departments add "Engineering" and "Sales", then in each person's panel set Priya Shah, Daniel Okafor and Ravi Kumar to Engineering and Charlotte Evans to Sales. Oliver Bennett keeps none.
3. Open `/people`.
4. The empty, one-person and manager-free charts each need their own data; their sections say how to get it.

## Entry and opening level

- [ ] "Diagram" sits beside the search field, before the Department filter.
- [ ] With the network panel open, opening People sends no `OrgChartPeople` request; pressing Diagram sends one with `first: 10000`.
- [ ] The modal is titled "People · Org chart", 90vw wide and 96vh tall on a desktop screen, and closes with × or Escape, which return focus to Diagram.
- [ ] At 1440 px, the title shows the chart's count beside it, such as "40 people" or "1 person"; at 390 px the count is hidden.
- [ ] The toolbar holds Focus and Department on the left and Collapse and Expand all at the right edge; on a phone the two buttons show icons only.
- [ ] While the read runs, three skeleton cards fill the chart; no card shows before the last page succeeds.
- [ ] It opens with Oliver Bennett and his direct reports in name order: James Whitfield, Lucy Fraser, Priya Shah and Rachel Doyle. Daniel Okafor and the teams below them stay hidden.
- [ ] Each card shows the photo, name and job title, then the department chip and the location on one row.
- [ ] Opening a branch lays out the shown cards again; the chart does not refit, and panning and zooming leave the cards where they are.
- [ ] With a search in the toolbar, the table keeps it, and the chart ignores it: it reads everyone the caller may read and shows "All people · table search does not apply". A department filter also stays on the table and the chart ignores it.
- [ ] Closing the chart returns to the same search, department, sort and page.

## Focus, Expand all and Collapse

- [ ] Focus sits in the toolbar and reads "Focus All" before anyone is focused: a muted "Focus" label and a bold value in one bordered box, with no colon.
- [ ] Open Focus, type "Dan" and pick Daniel Okafor. The chart shows only his line, Oliver Bennett → Priya Shah → Daniel Okafor, then Daniel's eight direct reports in name order, including future starter Lewis Grant. Daniel is centred at 100%, and Focus reads "Focus Daniel Okafor".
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
- [ ] The Department filter takes Engineering's colour, as on People, and reads "Department" at 1440 px and "Dept" at 390 px before the bold value.
- [ ] On Charlotte Evans's dimmed card, the chip stays a label and never opens the person, the card body focuses her and her name opens the panel.
- [ ] Reopen Diagram, focus Priya Shah and pick Engineering again: Expand all dims the newly shown cards outside Engineering, and choosing All in Focus keeps Engineering picked, dimming everyone outside it in the opening view.
- [ ] Choosing "All departments" clears the dimming and nothing moves.
- [ ] Closing and reopening starts at "All departments", and the People list's own Department filter still reads "All departments".

## Report chips

- [ ] A manager's card has a chip with the number of direct reports: Oliver 4, Priya 3 and Daniel 8. Someone without reports, such as Emily Clarke, has no chip.
- [ ] The chip sits centred on the card's bottom edge and shows a caret: down while its team is closed, up while it is open.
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
- [ ] People without managers: start a fresh company and add two people without a manager as [QA setup](setup.md#add-employees) shows. The chart shows all three as roots at 100% in rows of five, none with a chip, under an info box with the (i) icon.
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

## 1,000 people

A fresh company of 1,000 employees in four shapes, checked at 1440 × 900 and on a phone.

### Setup

Start a database without an owner (`pnpm dev --drop-db`) and follow [QA setup](setup.md): name the company, choose "Fresh company", and create the owner with `owner@example.com`, password `correct-horse-battery`, first name Avery and last name Abbott. Open `/people` at 1440 × 900 with the devtools console on that tab.

The development build is several times slower, so measure a production build: with the dev stack running, run `pnpm build`, then `API_PROXY_TARGET=<dev stack URL> pnpm --filter @getbroccoli/web preview --host 127.0.0.1`, and open the address it prints. The flag keeps the QA owner account off the network.

### Generator

Paste this in the console as the owner:

```js
window.shape = async (name) => {
  const post = async (query) => {
    const res = await fetch("/api/graphql", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query }),
    });
    const body = await res.json();
    if (body.errors) throw new Error(JSON.stringify(body.errors));
    return body.data;
  };
  const check = (label, payload) => {
    if (!payload.error) return;
    console.error(label, payload.error);
    throw new Error(`${label}: ${payload.error.message}`);
  };
  const read = async () =>
    (await post("{ employees(first: 1000) { edges { node { id email } } } }")).employees.edges.map(
      (edge) => edge.node,
    );
  const readIds = async () => {
    const ids = {};
    (await read()).forEach((p) => {
      const n = /^perf\.(\d{4})@example\.com$/.exec(p.email);
      if (p.email === "owner@example.com") ids[0] = p.id;
      else if (n) ids[+n[1]] = p.id;
    });
    return ids;
  };
  const id = await readIds();
  if (!id[0]) throw new Error("No owner@example.com; sign in as the owner");

  const first =
    "Alex Sam Jordan Taylor Morgan Casey Riley Jamie Avery Quinn Rowan Skyler Charlie Dakota Emerson Finley Harper Indigo Jules Kai Lennon Marlowe Noel Oakley Parker Reese Sage Toby Blake Drew Ellis Frankie".split(
      " ",
    );
  const last =
    "Adams Baker Clark Davis Evans Fisher Grant Hughes Irwin Jones Kelly Lewis Miller Nelson Owens Price Reed Smith Turner Ward Young Allen Brooks Cooper Dixon Edwards Foster Green Hall Ivory James King".split(
      " ",
    );
  const titles = [
    "Designer",
    "Engineer",
    "Analyst",
    "Manager",
    "Coordinator",
    "Recruiter",
    "Accountant",
    "Support Agent",
  ];
  const missing = [];
  for (let i = 1; i < 1000; i++) if (!id[i]) missing.push(i);
  let created = 0;
  let next = 0;
  const create = async () => {
    while (next < missing.length) {
      const i = missing[next++];
      const email = `perf.${String(i).padStart(4, "0")}@example.com`;
      const data = await post(
        `mutation { employees { create(input: { firstName: "${first[i % 32]}", lastName: "${last[Math.floor(i / 32)]}", email: "${email}", jobTitle: "${titles[i % 8]}" }) { employee { id } error { ... on Error { message } } } } }`,
      );
      check(`create ${email}`, data.employees.create);
      created++;
      if (created % 100 === 0) console.log(`created ${created}`);
    }
  };
  await Promise.all(Array.from({ length: 4 }, create));
  console.log(created ? `created ${created}` : "created 0");

  const map = await readIds();
  if (Object.keys(map).length < 1000) throw new Error("Expected 1,000 people");

  const manager = new Array(1000).fill(null);
  if (name === "flat") {
    for (let i = 1; i < 1000; i++) manager[i] = 0;
  } else if (name === "balanced") {
    for (let i = 1; i < 1000; i++) manager[i] = Math.floor((i - 1) / 10);
  } else if (name === "mixed") {
    for (let i = 1; i <= 8; i++) manager[i] = 0;
    for (let i = 9; i <= 208; i++) manager[i] = 1;
    manager[209] = 2;
    for (let i = 210; i <= 228; i++) manager[i] = i - 1;
    const queue = [3, 4, 5, 6, 7, 8];
    for (let i = 249; i < 1000;) {
      const parent = queue.shift();
      for (let k = 0; k < 6 && i < 1000; k++, i++) {
        manager[i] = parent;
        queue.push(i);
      }
    }
  } else if (name !== "manager-free") {
    throw new Error(`Unknown shape "${name}"`);
  }

  const set = async (label, employeeIds, managerId) => {
    const data = await post(
      `mutation { employees { setManagers(input: { employeeIds: ${JSON.stringify(employeeIds)}, managerId: ${managerId === null ? "null" : `"${managerId}"`} }) { error { ... on Error { message } } } } }`,
    );
    check(label, data.employees.setManagers);
  };
  await set(
    `${name}: clear`,
    Array.from({ length: 1000 }, (_, i) => map[i]),
    null,
  );

  const groups = {};
  for (let i = 1; i < 1000; i++) {
    if (manager[i] === null) continue;
    (groups[manager[i]] ||= []).push(map[i]);
  }
  for (const [m, list] of Object.entries(groups)) {
    await set(`${name}: manager ${m}`, list, map[+m]);
  }
  console.log(`${name}: ${created} created, ${Object.keys(groups).length} managers`);
  return { shape: name, created, managers: Object.keys(groups).length };
};
```

`await shape("balanced")` creates the 999 employees on the first call; later calls skip them and only apply the shape. The shapes are `"balanced"`, `"flat"`, `"mixed"` and `"manager-free"`. Every payload's error is logged; a non-null one stops the snippet, so fix it before measuring.

### Recorder

Reload, then paste this in the console:

```js
(() => {
  const events = [];
  const frames = [];
  new PerformanceObserver((list) =>
    list.getEntries().forEach((e) => events.push(e.duration)),
  ).observe({
    type: "event",
    durationThreshold: 16,
  });
  new PerformanceObserver((list) =>
    list.getEntries().forEach((e) => frames.push(e.duration)),
  ).observe({
    type: "long-animation-frame",
  });
  window.worst = () => {
    const worst = {
      event: Math.round(Math.max(0, ...events)),
      frame: Math.round(Math.max(0, ...frames)),
    };
    events.length = 0;
    frames.length = 0;
    return worst;
  };
})();
```

`worst()` returns the worst event duration and long frame since the last read, in ms, and clears them. Call it after each step below. Run this in Chrome, which records `long-animation-frame`.

A click or key answers when its event duration and every long frame until the chart settles stay under about 200 ms. A large change adds cards over a few frames: the press must answer within about 200 ms and no long frame over 200 ms may land while it fills. A full fill takes about 1-2 s on a desktop and about 5 s on the slowed phone; check "1,000 cards" once it has filled. A drag pan or wheel zoom answers when no long frame over 200 ms lands during the gesture. Loading is recorded, not gated: the `OrgChartPeople` request and the first cards. Collapse and Close removing 1,000 cards on the slowed phone are recorded, not gated: they take up to about 0.5 s, depending on the machine’s load.

### Checks

For each shape: paste the generator, run `await shape("<name>")`, reload, paste the recorder, press Diagram, and do the checks below. The first shape call logs 999 creates; the others log 0. `managers` reads 100 for balanced, 1 for flat, 148 for mixed and 0 for manager-free.

Pan, zoom, Focus and Close are measured from the full chart: before each, press Expand all and wait for 1,000 cards, then call `worst()` to clear, so only the action counts; manager-free already shows them.

- [ ] Every payload's error is null, and the counts match the line above.
- [ ] Record the `OrgChartPeople` time and the time to the first cards (loading, not gated).
- [ ] With no one focused, start from a collapsed (or opening) chart: settle, call `worst()` to clear, press Expand all once, wait for 1,000 cards, and read `worst()`: the event and every long frame while it fills stay under 200 ms. Flat shows one team of 999 under the owner. Manager-free opens with 1,000 cards and the hint, and Expand all changes nothing.
- [ ] Collapse: wait for it to settle, read `worst()` and record it, not gate it; on the slowed phone a full-chart Collapse may pass 200 ms and takes up to about 0.5 s. Call `worst()` to clear, then open and close a report chip: `worst()` is under 200 ms for the event and the frame. Only for balanced, flat and mixed; manager-free has no chips.
- [ ] Collapse, then press Expand all and Collapse again while it is still filling: only the collapsed cards remain. Only for balanced, flat and mixed; manager-free has nothing to fill after Collapse.
- [ ] Press Expand all and wait for 1,000 cards: Tab goes from card to card and on to the zoom controls, Shift+Tab back. Every shape, once its cards are mounted.
- [ ] Drag to pan across the widest row; wheel to zoom in and out; the zoom buttons and fit: `worst()` has no frame over 200 ms.
- [ ] Focus: type a generated name; `worst()` is under 200 ms, the `EmployeeOptions` request is under 200 ms in the network panel, and picking the employee shows the focused chart with its event under 200 ms. Then All.
- [ ] Close with ×: `worst()` is under 200 ms at 1440 × 900; on the slowed phone record a full-chart Close, do not fail it.
- [ ] At 390 × 844 with touch emulation and 4× CPU slowdown in Chrome's Performance panel, repeat these checks by tap and drag; record "throttled" or "unthrottled".

## Desktop and 390 px

- [ ] At 1440 × 900, the chart is still a centred modal 90vw wide and 96vh tall.
- [ ] At 390 × 844, opening Diagram shows the chart as a full-height bottom sheet: no sideways page scroll, the title and × are visible, the toolbar stays on one row with truncated picker values and the zoom controls are reachable.
- [ ] At 1440 px, the opening set fits, each manager sits above their reports with a line between them, and the title and controls are reachable without the page scrolling.
- [ ] At 390 px, the toolbar wraps and Diagram stays reachable next to the search field and Department filter.
- [ ] At 390 px, the modal fits the screen without the page scrolling sideways, and a card's name, job title and location are readable.
- [ ] At 390 px, panning reaches every card of an open team, the zoom controls stay reachable, and following a name opens the panel and closes back to People.
- [ ] At 390 px, the toolbar stays on one row without sideways page scroll, the Focus picker's popover fits the screen, and a focused card fits at 100%.
- [ ] At 390 px, focusing Daniel Okafor shows "Drag to see all 8 reports" at the bottom right of the chart; at 1440 px the same focus shows no hint.
- [ ] At 390 px, tapping a card focuses that person, Expand all and Collapse still act on the focused branch, All returns to the opening view, and panning still works.
- [ ] At 390 px, the department chips, the Engineering pick and "All departments" work as at 1440 px: the toolbar stays on one row without sideways page scroll, the chip fits the card, and the dimming reads on a phone.
- [ ] Run the 1,000 people section at both sizes: 1440 × 900 and 390 × 844.
