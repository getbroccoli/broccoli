import type { RecordTypeRegistration, RecordTypeRegistry } from "@getbroccoli/sdk/records";
import { expect, it } from "vitest";

import { SYSTEM } from "#test/support";
import { createImportLinkService } from "./importLinkService";

const text = (name: string, label: string) => ({ name, label, kind: "text" as const });

const asset = {
  port: {
    title: "name",
    fields: [
      text("name", "Name"),
      { name: "model", label: "Model", kind: "link", to: "acme.Model" },
    ],
  },
  create: { fields: ["name", "model"], createsMissing: { model: ["manufacturer", "notes"] } },
} as unknown as RecordTypeRegistration;

const registry = {
  "acme.Asset": asset,
  "acme.Model": {
    port: {
      title: "name",
      fields: [text("name", "Name"), text("manufacturer", "Manufacturer"), text("notes", "Notes")],
    },
    create: { fields: ["name", "manufacturer"] },
  },
} as unknown as RecordTypeRegistry;

it("adds a column for each field a new linked record's create takes, after its link", async () => {
  const links = createImportLinkService({
    registry,
    employees: { list: () => Promise.reject(new Error("unused")) },
  });

  const fields = await links.importFields(SYSTEM, asset, []);

  expect(fields).toMatchObject([
    { name: "name", required: true },
    { name: "model", createsMissing: true },
    {
      name: "model.manufacturer",
      label: "Model Manufacturer",
      required: false,
      ofNewRecord: { link: "model", field: "manufacturer" },
    },
  ]);
  expect(fields).toHaveLength(3);
});
