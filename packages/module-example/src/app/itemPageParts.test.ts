import { expect, it } from "vitest";
import type { PageSpec } from "@getbroccoli/web-sdk/pages";

import { itemPages } from "./itemPages";
import { ITEM_FIELDS } from "./itemRecordType";

it("shows a past item date in red", () => {
  expect(ITEM_FIELDS.find((field) => field.name === "date")).toMatchObject({
    kind: "date",
    pastTone: "NEGATIVE",
  });
});

it("shows an icon before the Done status", () => {
  const status = ITEM_FIELDS.find((field) => field.name === "status");

  expect(status?.options?.find((option) => option.id === "done")?.icon).toBe("Check");
});

it("shows a note and a Set status sub-menu on the item page", () => {
  const page = itemPages.find((item) => item.path === "/items/:item");
  const spec = page?.spec as PageSpec | undefined;

  expect(spec?.elements.note).toMatchObject({
    type: "Note",
    props: { text: "The date shows in red once it has passed." },
  });
  expect(spec?.elements.setStatus).toMatchObject({
    type: "Menu",
    props: { label: "Set status", icon: "Cube" },
    children: ["markPlanned", "markActive", "markDone"],
  });
  expect(spec?.elements.menu).toMatchObject({
    type: "Menu",
    children: ["setStatus", "setColour"],
  });
  expect(spec?.elements.markDone).toMatchObject({
    type: "Button",
    props: {
      label: "Done",
      icon: "Check",
      requires: {
        recordType: "acme.example.Item",
        recordId: { $state: "/route/item/id" },
        access: "update",
      },
    },
  });
});
