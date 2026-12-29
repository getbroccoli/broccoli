import { expect, it } from "vitest";

import { changedFields, toggleProfile, toUpdateInput, type EmployeeValues } from "./employeeDraft";

it("leaves saved fields unchanged when they are absent from the draft", () => {
  const fields = changedFields(saved, {});

  expect(fields).toEqual([]);
});

it("removes a change when its draft value matches the saved value", () => {
  const fields = changedFields(saved, { firstName: "Avery" });

  expect(fields).toEqual([]);
});

it("treats an empty draft string as the same as a saved null", () => {
  const fields = changedFields(saved, { jobTitle: "" });

  expect(fields).toEqual([]);
});

it("includes clearing a saved value as a change", () => {
  const fields = changedFields(saved, { email: "" });

  expect(fields).toEqual(["email"]);
});

it("returns changed fields in employee field order", () => {
  const fields = changedFields(saved, {
    startDate: "2025-01-06",
    jobTitle: "Designer",
    email: "avery.chen@example.com",
    lastName: "Chen",
    firstName: "Robin",
  });

  expect(fields).toEqual(["firstName", "lastName", "email", "jobTitle", "startDate"]);
});

it("sends the id and only fields that changed", () => {
  const input = toUpdateInput(
    "employee-1",
    saved,
    { firstName: "Avery", jobTitle: "Designer" },
    "",
  );

  expect(input).toStrictEqual({ id: "employee-1", jobTitle: "Designer" });
});

it("sends a cleared field as null", () => {
  const input = toUpdateInput("employee-1", saved, { email: "" }, "");

  expect(input).toStrictEqual({ id: "employee-1", email: null });
});

it("sends a cleared end date as null", () => {
  const input = toUpdateInput(
    "employee-1",
    { ...saved, endDate: "2027-06-30" },
    { endDate: "" },
    "",
  );

  expect(input).toStrictEqual({ id: "employee-1", endDate: null });
});

it("sends a changed manager as managerId", () => {
  const input = toUpdateInput("employee-1", saved, { manager: "employee-2" }, "");

  expect(input).toStrictEqual({ id: "employee-1", managerId: "employee-2" });
});

it("sends a cleared manager as a null managerId", () => {
  const input = toUpdateInput(
    "employee-1",
    { ...saved, manager: "employee-2" },
    { manager: "" },
    "",
  );

  expect(input).toStrictEqual({ id: "employee-1", managerId: null });
});

it("tracks changed permission profiles without sending them in the employee update", () => {
  const draft = { permissionProfiles: "EMPLOYEE,ADMIN" };

  const fields = changedFields(saved, draft);
  const input = toUpdateInput("employee-1", saved, draft, "");

  expect(fields).toEqual(["permissionProfiles"]);
  expect(input).toStrictEqual({ id: "employee-1" });
});

it("keeps the draft clean when only the permission profile order changes", () => {
  const values = { ...saved, permissionProfiles: "EMPLOYEE,ADMIN,acme.fleet.DISPATCHER" };
  const draft = { permissionProfiles: "EMPLOYEE,acme.fleet.DISPATCHER,ADMIN" };

  expect(changedFields(values, draft)).toEqual([]);
});

it("keeps the Dispatcher profile when adding Admin", () => {
  expect(toggleProfile("EMPLOYEE,acme.fleet.DISPATCHER", "ADMIN", true)).toBe(
    "EMPLOYEE,acme.fleet.DISPATCHER,ADMIN",
  );
});

it("keeps the Dispatcher profile when removing Admin", () => {
  expect(toggleProfile("EMPLOYEE,ADMIN,acme.fleet.DISPATCHER", "ADMIN", false)).toBe(
    "EMPLOYEE,acme.fleet.DISPATCHER",
  );
});

it("trims the change reason before sending it", () => {
  const input = toUpdateInput("employee-1", saved, { jobTitle: "Designer" }, "  New role  ");

  expect(input).toStrictEqual({ id: "employee-1", jobTitle: "Designer", changeReason: "New role" });
});

it("omits a blank change reason", () => {
  const input = toUpdateInput("employee-1", saved, { jobTitle: "Designer" }, "  \n ");

  expect(input).toStrictEqual({ id: "employee-1", jobTitle: "Designer" });
});

it("returns changed custom and built-in keys in their saved order", () => {
  const values = { "example.quota": "12", ...saved, "example.territory": "north" };
  const draft = { "example.territory": "south", firstName: "Kit", "example.quota": "15" };

  expect(changedFields(values, draft)).toEqual(["example.quota", "firstName", "example.territory"]);
});

it("sends just the changed custom fields in declaration order", () => {
  const values = {
    ...saved,
    "example.quota": "0",
    "example.remote": "false",
    "example.territory": "south",
  };
  const draft = {
    jobTitle: "Lead",
    "example.territory": "north",
    "example.remote": "false",
    "example.quota": "12.5",
  };

  const input = toUpdateInput("employee-1", values, draft, "", [
    { id: "example.quota", type: "NUMBER" },
    { id: "example.remote", type: "BOOLEAN" },
    { id: "example.territory", type: "CHOICE" },
  ]);

  expect(input).toStrictEqual({
    id: "employee-1",
    jobTitle: "Lead",
    fields: [
      { fieldId: "example.quota", valueJson: 12.5 },
      { fieldId: "example.territory", valueJson: "north" },
    ],
  });
});

it.each([
  ["empty", ""],
  ["spaces-only", "   "],
] as const)("sends null for a custom number when its draft is %s", (_, draft) => {
  const input = toUpdateInput(
    "employee-1",
    { ...saved, "example.quota": "5" },
    { "example.quota": draft },
    "",
    [{ id: "example.quota", type: "NUMBER" }],
  );

  expect(input).toStrictEqual({
    id: "employee-1",
    fields: [{ fieldId: "example.quota", valueJson: null }],
  });
});

it.each(["twelve", "Infinity"])(
  "preserves invalid number text %s for server validation",
  (text) => {
    const input = toUpdateInput(
      "employee-1",
      { ...saved, "example.quota": null },
      { "example.quota": text },
      "",
      [{ id: "example.quota", type: "NUMBER" }],
    );

    expect(input).toStrictEqual({
      id: "employee-1",
      fields: [{ fieldId: "example.quota", valueJson: text }],
    });
  },
);

it.each([
  ["true", true],
  ["false", false],
] as const)("sends %s as a JSON boolean", (draft, expected) => {
  const input = toUpdateInput(
    "employee-1",
    { ...saved, "example.remote": null },
    { "example.remote": draft },
    "",
    [{ id: "example.remote", type: "BOOLEAN" }],
  );

  expect(input).toStrictEqual({
    id: "employee-1",
    fields: [{ fieldId: "example.remote", valueJson: expected }],
  });
});

it.each([
  ["TEXT", "001"],
  ["DATE", "2028-02-29"],
  ["PERSON", "employee-2"],
] as const)("keeps a %s value as text", (type, text) => {
  const input = toUpdateInput(
    "employee-1",
    { ...saved, "example.value": null },
    { "example.value": text },
    "",
    [{ id: "example.value", type }],
  );

  expect(input).toStrictEqual({
    id: "employee-1",
    fields: [{ fieldId: "example.value", valueJson: text }],
  });
});

it("omits fields when no custom value changed", () => {
  const input = toUpdateInput(
    "employee-1",
    { ...saved, "example.remote": "false" },
    { jobTitle: "Lead", "example.remote": "false" },
    "",
    [{ id: "example.remote", type: "BOOLEAN" }],
  );

  expect(input).toStrictEqual({ id: "employee-1", jobTitle: "Lead" });
});

const saved: EmployeeValues = {
  firstName: "Avery",
  lastName: "Morgan",
  email: "avery@example.com",
  jobTitle: null,
  location: null,
  department: null,
  manager: null,
  startDate: null,
  endDate: null,
  permissionProfiles: null,
};
