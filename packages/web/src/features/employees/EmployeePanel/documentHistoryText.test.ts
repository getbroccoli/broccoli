import { expect, it } from "vitest";

import { documentChangeSentence } from "./documentHistoryText";

const FILE = "Payslip.pdf";

it("names the document added, renamed or deleted, and its category", () => {
  const added = [change("document", null, FILE), change("documentCategory", null, "Payslips")];
  const deleted = [change("document", FILE, null), change("documentCategory", "Payslips", null)];

  expect(documentChangeSentence(added)).toBe("added “Payslip.pdf” to Payslips");
  expect(documentChangeSentence([change("document", "Scan.pdf", FILE)])).toBe(
    "renamed “Scan.pdf” to “Payslip.pdf”",
  );
  expect(documentChangeSentence(deleted)).toBe("deleted “Payslip.pdf” from Payslips");
});

it.each([
  ["another folder", [change("documentFolder", "2025", "2026")], "from 2025 to 2026"],
  [
    "another category",
    [change("documentCategory", "Contract", "Payslips")],
    "from Contract to Payslips",
  ],
  [
    "a folder of another category",
    [
      change("documentCategory", "Contract", "Payslips"),
      change("documentFolder", "Contract", "2026"),
    ],
    "from Contract to Payslips › 2026",
  ],
  ["a folder hidden from the reader", [hidden("documentFolder")], "to another folder"],
])("names the document moved to %s", (_, places, words) => {
  expect(documentChangeSentence([change("document", FILE, FILE), ...places])).toBe(
    `moved “Payslip.pdf” ${words}`,
  );
});

it("names the document whose readers changed", () => {
  const changes = [
    change("document", FILE, FILE),
    change("documentVisibility", "VISIBLE_TO_HR_ONLY", "VISIBLE_TO_HR_AND_EMPLOYEE"),
  ];

  expect(documentChangeSentence(changes)).toBe(
    "changed who can see “Payslip.pdf” from “Only HR” to “HR and the employee”",
  );
});

it.each([
  ["added", { oldHidden: false }],
  ["deleted", { newHidden: false }],
  ["changed", {}],
])("says a document the reader may not see was %s, without its name", (verb, sides) => {
  const changes = [{ ...hidden("document"), ...sides }, hidden("documentCategory")];

  expect(documentChangeSentence(changes)).toBe(`${verb} a document you can’t see`);
});

it("leaves other changes, and moves stored without the document's name, to the usual wording", () => {
  expect(documentChangeSentence([change("jobTitle", null, "Designer")])).toBeNull();
  expect(documentChangeSentence([change("documentFolder", "2025", "2026")])).toBeNull();
});

function change(field: string, oldLabel: string | null, newLabel: string | null) {
  return { field, oldLabel, newLabel, oldHidden: false, newHidden: false };
}

function hidden(field: string) {
  return { field, oldLabel: null, newLabel: null, oldHidden: true, newHidden: true };
}
