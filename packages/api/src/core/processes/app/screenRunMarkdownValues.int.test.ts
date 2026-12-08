import {
  board,
  dispatch,
  EXAMPLE_RECORD,
  expect,
  recordHistory,
  screenRunPerson,
  screenRunProcess,
  test,
} from "#test/support";

const NOTES = "# Private notes\n\n- [ ] call back\n";

test("sends a Markdown field's value to the action but never back to a viewer", async ({
  orm,
  seed,
}) => {
  const person = await screenRunPerson(orm, seed);
  const run = notesProcess(orm, person);
  const { id } = await run.start(person.user!.employeeId);

  const saved = await run.answer(id, 1, "save", { form: { notes: NOTES } });

  const history = await recordHistory.read(orm, "example", EXAMPLE_RECORD.recordId, {});
  expect(JSON.stringify(history.edges)).toContain(JSON.stringify(NOTES));
  expect(saved).toMatchObject({ screenRun: { page: { visit: 3, stepKey: "edit" } } });
  expect(JSON.stringify(saved)).not.toContain("Private notes");
  expect(JSON.stringify(await run.read(id))).not.toContain("Private notes");
});

/** A person edits the run subject's notes in a form, and Save hands them to an action. */
function notesProcess(...[orm, person]: Parameters<typeof screenRunProcess>) {
  const process = {
    ...dispatch,
    subject: { recordType: "example" },
    steps: [
      {
        kind: "page",
        key: "edit",
        page: "notes",
        after: ["save"],
        results: ["save"],
        values: { notes: "/form/notes" },
      },
      {
        kind: "action",
        key: "save",
        after: [{ step: "edit", when: { result: "save" } }],
        action: { name: "test.note", params: { note: { $step: "edit.values.notes" } } },
      },
    ],
  } as const;
  const page = {
    ...board(),
    id: "notes",
    title: "Edit notes",
    spec: {
      root: "page",
      elements: {
        page: { type: "Page", props: { title: "Edit notes" }, children: ["form", "save"] },
        form: {
          type: "RecordForm",
          props: {
            recordType: "example",
            recordId: { $state: "/run/subject" },
            fields: ["notes"],
            state: { $bindState: "/form" },
          },
        },
        save: {
          type: "Button",
          props: { label: "Save" },
          on: { press: { action: "result", params: { code: "save" } } },
        },
      },
    },
  };
  return screenRunProcess(orm, person, { processes: [process], pages: [page] });
}
