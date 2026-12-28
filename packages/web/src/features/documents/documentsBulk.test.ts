import { expect, it } from "vitest";

import { bulkOffer, type OwnedDocument } from "./documentsBulk";

const ana = { id: "ana", firstName: "Ana", lastName: "Silva" };
const ben = { id: "ben", firstName: "Ben", lastName: "Okafor" };

function owned(employee: OwnedDocument["employee"], canUpdate: boolean, canDelete: boolean) {
  return { employee, document: { access: { canUpdate, canDelete } } } as OwnedDocument;
}

it("offers what the viewer may do with every selected document", () => {
  const offer = bulkOffer([owned(ana, true, true), owned(ana, true, true)]);

  expect(offer).toEqual({ move: "ready", delete: "ready" });
});

it("leaves out what the viewer may do with none of them", () => {
  const offer = bulkOffer([owned(ana, true, false), owned(ana, true, false)]);

  expect(offer).toEqual({ move: "ready", delete: undefined });
});

it("holds back what the viewer may do with only some of them", () => {
  const offer = bulkOffer([owned(ana, true, true), owned(ana, false, true)]);

  expect(offer).toEqual({ move: "notAll", delete: "ready" });
});

it("moves only one person's documents at a time", () => {
  const offer = bulkOffer([owned(ana, true, true), owned(ben, true, true)]);

  expect(offer).toEqual({ move: "severalPeople", delete: "ready" });
});
