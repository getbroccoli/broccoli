import { expect, it } from "vitest";

import { type HeldProfile, testGrid } from "./permissionTest";

it("skips a grant restricted to records in the subject grid", () => {
  const holder: HeldProfile = {
    label: "Contracts",
    active: true,
    grants: [
      {
        object: "document",
        actions: ["read"],
        scope: "self",
        onlyRecords: { category: ["contract"] },
      },
    ],
    operations: [],
  };

  const [document] = testGrid([holder], [DOCUMENT_OBJECT]).objects;

  expect(document).toMatchObject({ reached: false, shown: [] });
});

it("shows an ordinary grant on the same object as a restricted one", () => {
  const holder: HeldProfile = {
    label: "Holder",
    active: true,
    grants: [
      {
        object: "document",
        actions: ["read"],
        scope: "self",
        onlyRecords: { category: ["contract"] },
      },
      { object: "document", actions: ["read"], scope: "all" },
    ],
    operations: [],
  };

  const [document] = testGrid([holder], [DOCUMENT_OBJECT]).objects;

  expect(document).toMatchObject({ reached: true, shown: ["all"] });
});

const DOCUMENT_OBJECT = { object: "document", actions: ["read"], fields: [] };
