import { PERMISSION_PROFILES } from "@getbroccoli/sdk/security";

import { expect, SYSTEM, test } from "#test/support";

import { createSandboxPeopleService } from "./sandboxPeopleService";

test("fills each person's job title", async ({ orm, seed }) => {
  await seed.owner();
  const benUser = await seed.user({ email: "ben@example.com" });
  await seed.employee({
    firstName: "Ben",
    lastName: "Okafor",
    jobTitle: "Finance Analyst",
    userId: benUser.id,
  });
  const people = createSandboxPeopleService(orm, PERMISSION_PROFILES);

  const page = await people.readPeople(SYSTEM, { search: "", after: null });

  expect(page.people).toContainEqual(
    expect.objectContaining({ id: benUser.id, jobTitle: "Finance Analyst" }),
  );
});

test("names the manager when that manager is in the same list", async ({ orm, seed }) => {
  await seed.owner();
  const markUser = await seed.user({ email: "mark@example.com" });
  const mark = await seed.employee({
    firstName: "Mark",
    lastName: "Davies",
    userId: markUser.id,
  });
  const benUser = await seed.user({ email: "ben@example.com" });
  const ben = await seed.employee({ firstName: "Ben", lastName: "Okafor", userId: benUser.id });
  await seed.manager(ben.id, mark.id);
  const people = createSandboxPeopleService(orm, PERMISSION_PROFILES);

  const page = await people.readPeople(SYSTEM, { search: "", after: null });

  expect(page.people).toContainEqual(
    expect.objectContaining({ id: benUser.id, managerId: markUser.id }),
  );
});

test("finds people by job title", async ({ orm, seed }) => {
  await seed.owner();
  const benUser = await seed.user({ email: "ben@example.com" });
  await seed.employee({
    firstName: "Ben",
    lastName: "Okafor",
    jobTitle: "Finance Analyst",
    userId: benUser.id,
  });
  const people = createSandboxPeopleService(orm, PERMISSION_PROFILES);

  const page = await people.readPeople(SYSTEM, { search: "finance", after: null });

  expect(page.people.map(({ id }) => id)).toEqual([benUser.id]);
});
