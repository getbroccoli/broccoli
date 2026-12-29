process.env.TZ = "America/Los_Angeles";

import { expect, it } from "vitest";
import { formatCalendarDate } from "@getbroccoli/web-sdk/format";

import { type HistoryLine, labelInSentence, longChangeOf, summaryOf } from "./historyLines";
import type { RecordDescription } from "../recordDescription";

it("summarises one changed field with its label and stored text", () => {
  const summary = summaryOf(line, description);

  expect(summary).toEqual({
    kind: "changed",
    label: "Job title",
    oldValue: "Designer",
    newValue: "Lead designer",
  });
});

it("reads a labels line as the names it added and removed", () => {
  const labels = [
    change({ field: "labels", newValue: "Urgent" }),
    change({ field: "labels", oldValue: "Bug" }),
  ];

  expect(summaryOf({ ...line, changes: labels }, description)).toEqual({
    kind: "labels",
    added: ["Urgent"],
    removed: ["Bug"],
  });
});

it("summarises one changed field with its stored labels instead of ids", () => {
  const fieldChange = change({
    field: "manager",
    oldValue: "00000000-0000-4000-8000-000000000001",
    newValue: "00000000-0000-4000-8000-000000000002",
    oldLabel: "Robin Reed",
    newLabel: "Taylor Brook",
  });

  const summary = summaryOf({ ...line, changes: [fieldChange] }, description);

  expect(summary).toEqual({
    kind: "changed",
    label: "Manager",
    oldValue: "Robin Reed",
    newValue: "Taylor Brook",
  });
});

it("counts a changed line when a long filename changes for the same document id", () => {
  const documentId = "00000000-0000-4000-8000-000000000001";
  const filenameStem =
    "2026-employee-handbook-for-permanent-and-fixed-term-staff-across-the-united-kingdom-including-regional-policies-and-procedures";
  const fieldChange = change({
    field: "document",
    oldValue: documentId,
    newValue: documentId,
    oldLabel: `${filenameStem}-draft.pdf`,
    newLabel: `${filenameStem}-approved.pdf`,
  });

  const summary = summaryOf({ ...line, changes: [fieldChange] }, description);

  expect(summary).toMatchObject({ kind: "changed", diff: { kind: "changed", lines: 1 } });
});

it("shows Hidden for a hidden old reference while keeping the visible new label", () => {
  const fieldChange = change({
    field: "manager",
    oldHidden: true,
    newValue: "00000000-0000-4000-8000-000000000002",
    newLabel: "Taylor Brook",
  });

  const summary = summaryOf({ ...line, changes: [fieldChange] }, description);

  expect(summary).toEqual({
    kind: "changed",
    label: "Manager",
    oldValue: "Hidden",
    newValue: "Taylor Brook",
  });
});

it("formats both values using the changed field's formatter", () => {
  const fieldChange = change({
    field: "startDate",
    oldValue: "2025-01-06",
    newValue: "2025-02-07",
  });

  const summary = summaryOf({ ...line, changes: [fieldChange] }, description);

  expect(summary).toEqual({
    kind: "changed",
    label: "Start date",
    oldValue: "6 Jan 2025",
    newValue: "7 Feb 2025",
  });
});

it("keeps a missing old value null when a field is set", () => {
  const fieldChange = change({
    field: "startDate",
    newValue: "2025-01-06",
  });

  const summary = summaryOf({ ...line, changes: [fieldChange] }, description);

  expect(summary).toEqual({
    kind: "changed",
    label: "Start date",
    oldValue: null,
    newValue: "6 Jan 2025",
  });
});

it("keeps a missing new value null when a field is cleared", () => {
  const fieldChange = change({
    field: "startDate",
    oldValue: "2025-01-06",
  });

  const summary = summaryOf({ ...line, changes: [fieldChange] }, description);

  expect(summary).toEqual({
    kind: "changed",
    label: "Start date",
    oldValue: "6 Jan 2025",
    newValue: null,
  });
});

it("lowers a label inside a sentence but keeps an acronym as it is", () => {
  expect([labelInSentence("Job title"), labelInSentence("VIN")]).toEqual(["job title", "VIN"]);
});

it("labels a custom field missing from the description with its declaration id", () => {
  const fieldChange = change({
    field: "fields.example.territory",
    newValue: "north",
    newLabel: "North",
  });

  const summary = summaryOf({ ...line, changes: [fieldChange] }, description);

  expect(summary).toMatchObject({ kind: "changed", label: "example.territory" });
});

it("labels a custom field a page lists under its declaration id with that field's label", () => {
  const territory = { key: "example.territory", label: "Territory", editor: "text" as const };
  const fieldChange = change({ field: "fields.example.territory", newValue: "north" });

  const summary = summaryOf(
    { ...line, changes: [fieldChange] },
    { ...description, fields: [...description.fields, { ...territory, format: (value) => value }] },
  );

  expect(summary).toMatchObject({ kind: "changed", label: "Territory" });
});

it("labels an unknown field in sentence case and leaves its values unformatted", () => {
  const fieldChange = change({
    field: "costCenter",
    oldValue: "001",
    newValue: "002",
  });

  const summary = summaryOf({ ...line, changes: [fieldChange] }, description);

  expect(summary).toEqual({
    kind: "changed",
    label: "Cost center",
    oldValue: "001",
    newValue: "002",
  });
});

it("summarises several changed fields with their labels in change order", () => {
  const changes = [
    change({
      field: "jobTitle",
      oldValue: "Designer",
      newValue: "Lead designer",
    }),
    change({
      field: "costCenter",
      newValue: "002",
    }),
  ];

  const summary = summaryOf({ ...line, changes }, description);

  expect(summary).toEqual({ kind: "updatedMany", labels: ["Job title", "Cost center"] });
});

it("names a created record from its title field's new value", () => {
  const changes = [
    change({
      field: "jobTitle",
      newValue: "Designer",
    }),
    change({
      field: "firstName",
      newValue: "Avery",
    }),
  ];

  const summary = summaryOf({ ...line, operation: "CREATED", changes }, description);

  expect(summary).toEqual({
    kind: "created",
    title: "Avery",
    labels: ["Job title", "First name"],
  });
});

it("describes terms created when time off was turned on as set up", () => {
  const changes = [change({ field: "name", newValue: "England and Wales" })];

  const summary = summaryOf(
    { ...line, operation: "CREATED", cause: { kind: "TIME_OFF_TURNED_ON" }, changes },
    termsDescription,
  );

  expect(summary).toEqual({ kind: "sentence", text: "set up England and Wales" });
});

it("describes terms created directly as created", () => {
  const changes = [change({ field: "name", newValue: "Senior staff" })];

  const summary = summaryOf(
    { ...line, operation: "CREATED", cause: { kind: "EDITED_DIRECTLY" }, changes },
    termsDescription,
  );

  expect(summary).toEqual({ kind: "sentence", text: "created Senior staff" });
});

it("leaves a created record's title null when its title field is missing", () => {
  const summary = summaryOf({ ...line, operation: "CREATED" }, description);

  expect(summary).toEqual({ kind: "created", title: null, labels: ["Job title"] });
});

it("names a deleted record from its title field's old value", () => {
  const changes = [
    change({
      field: "firstName",
      oldValue: "Avery",
    }),
  ];

  const summary = summaryOf({ ...line, operation: "DELETED", changes }, description);

  expect(summary).toEqual({ kind: "deleted", title: "Avery" });
});

it("leaves a deleted record's title null when its title field is missing", () => {
  const summary = summaryOf({ ...line, operation: "DELETED" }, description);

  expect(summary).toEqual({ kind: "deleted", title: null });
});

it("counts a long change's lines the way its diff reads", () => {
  const fieldChange = change({
    field: "jobTitle",
    oldValue: "Heading\nDraft\nFooter",
    newValue: "Heading\nReady\nFooter",
  });

  const long = longChangeOf(fieldChange, description);

  expect(long).toEqual({
    oldValue: "Heading\nDraft\nFooter",
    newValue: "Heading\nReady\nFooter",
    diff: { kind: "changed", lines: 1 },
    markdown: false,
  });
});

const line: HistoryLine = {
  id: "history-line",
  operation: "UPDATED",
  occurredAt: "2026-10-23T12:00:00Z",
  author: { kind: "SIGNED_IN_USER", userId: "avery", email: "avery@example.com", name: null },
  cause: { kind: "EDITED_DIRECTLY", key: "EDITED_DIRECTLY", label: null, processRun: null },
  reason: null,
  changes: [
    change({
      field: "jobTitle",
      oldValue: "Designer",
      newValue: "Lead designer",
    }),
  ],
};

type FieldChange = Parameters<typeof summaryOf>[0]["changes"][number];

function change(overrides: Pick<FieldChange, "field"> & Partial<FieldChange>): FieldChange {
  return {
    oldValue: null,
    newValue: null,
    oldLabel: null,
    newLabel: null,
    oldHidden: false,
    newHidden: false,
    ...overrides,
  };
}

const description: RecordDescription = {
  titleField: "firstName",
  fields: [
    {
      key: "firstName",
      label: "First name",
      section: "Personal",
      editor: "text",
      format: (value) => value,
    },
    {
      key: "jobTitle",
      label: "Job title",
      section: "Job",
      editor: "text",
      format: (value) => value,
    },
    {
      key: "startDate",
      label: "Start date",
      section: "Job",
      editor: "date",
      format: (value) => formatCalendarDate(value) ?? value,
    },
  ],
};

const termsDescription: RecordDescription = {
  titleField: "name",
  fields: [],
  createdAs: {
    TIME_OFF_TURNED_ON: "records.history.setUp",
    EDITED_DIRECTLY: "records.history.createdAs",
  },
};
