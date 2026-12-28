import { expect, it } from "vitest";

import { bulkOffer, deleteBody, leftUndeletedText, type OwnedDocument } from "./documentsBulk";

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

it("says whose documents a delete takes away, by name up to three people", () => {
  const cara = { id: "cara", firstName: "Cara", lastName: "Lund" };
  const dan = { id: "dan", firstName: "Dan", lastName: "Reed" };
  const ownedBy = (...people: OwnedDocument["employee"][]) =>
    deleteBody(people.map((employee) => owned(employee, true, true)));
  const lost = "Everyone who can see them loses them at once. This can’t be undone.";

  expect(ownedBy(ana, ana)).toBe(`These belong to Ana Silva. ${lost}`);
  expect(ownedBy(ana, ben, ana)).toBe(`These belong to Ana Silva and Ben Okafor. ${lost}`);
  expect(ownedBy(ana, ben, cara, dan)).toBe(`These belong to 4 people. ${lost}`);
  expect(ownedBy(null, null)).toBe(lost);
});

it("names the documents a delete left behind, up to three", () => {
  const named = (...names: string[]) => names.map((name) => ({ name }));

  expect(leftUndeletedText(named("a.pdf", "b.pdf"), "No answer.")).toBe(
    "Not deleted: a.pdf and b.pdf. No answer.",
  );
  expect(leftUndeletedText(named("a.pdf", "b.pdf", "c.pdf", "d.pdf"), "No answer.")).toBe(
    "Not deleted: 4 documents. No answer.",
  );
});
