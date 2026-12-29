import { expect, test } from "vitest";

import { previewOf } from "./bulkChange";

const LONDON = "london";

const asset = (id: string, values: object, editableFields = ["condition", "location"]) => ({
  id,
  title: id,
  valuesJson: { status: "IN_STOCK", holder: null, location: null, ...values },
  access: { editableFields },
});

test("shows which assets can be handed out and why the others can't", () => {
  const rows = [
    asset("laptop", {}),
    asset("phone", { status: "ASSIGNED", holder: "sam" }),
    asset("van", { status: "RETIRED" }),
    asset("desk", {}, []),
  ];

  expect(previewOf("handOut", rows, { employeeId: "me", location: undefined })).toEqual({
    changing: [{ id: "laptop", title: "laptop" }],
    leftOut: [
      { id: "phone", title: "phone", reason: "ASSIGNED" },
      { id: "van", title: "van", reason: "RETIRED" },
      { id: "desk", title: "desk", reason: "OUT_OF_REACH" },
    ],
  });
});

test("leaves out what the viewer holds when taking back", () => {
  const rows = [asset("phone", { status: "ASSIGNED", holder: "me" })];

  const { leftOut } = previewOf("takeBack", rows, { employeeId: "me", location: undefined });

  expect(leftOut).toMatchObject([{ reason: "HELD_BY_YOU" }]);
});

test("leaves out an asset already at the chosen location, and none before one is chosen", () => {
  const rows = [asset("laptop", { location: LONDON }), asset("phone", {})];
  const changingTo = (location: string | null | undefined) =>
    previewOf("setLocation", rows, { employeeId: "me", location }).changing.map(({ id }) => id);

  expect(changingTo(LONDON)).toEqual(["phone"]);
  expect(changingTo(null)).toEqual(["laptop"]);
  expect(changingTo(undefined)).toEqual(["laptop", "phone"]);
});

test("leaves out an asset whose fields the change writes aren't the viewer's to change", () => {
  const rows = [asset("phone", { status: "ASSIGNED", holder: "sam" }, ["condition", "notes"])];
  const viewer = { employeeId: "me", location: undefined };

  expect(previewOf("takeBack", rows, viewer).leftOut).toMatchObject([{ reason: "OUT_OF_REACH" }]);
});
