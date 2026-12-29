import {
  employeeServices,
  expect,
  OWNER,
  PNG,
  signedIn,
  storedFileIds,
  test,
  WEBP,
} from "#test/support";

test("lets an employee save their own photo for colleagues to see", async ({ orm, seed }) => {
  const anna = await seed.employee();
  const colleague = await seed.employee();
  const employees = employeeServices(orm);

  const { employee, historyLine } = await employees.saveAvatar(
    signedIn(orm, { profiles: ["EMPLOYEE"], employeeId: anna.id }),
    { id: anna.id, bytes: PNG },
  );

  const asColleague = signedIn(orm, { profiles: ["EMPLOYEE"], employeeId: colleague.id });
  expect(await employees.readAvatar(asColleague, employee!.avatarFileId!)).toMatchObject({
    mimeType: "image/webp",
  });
  expect(historyLine!.changes).toEqual([
    expect.objectContaining({ field: "avatar", oldValue: null, newValue: null }),
  ]);
});

test("refuses an employee changing or removing a colleague's photo", async ({ orm, seed }) => {
  const anna = await seed.employee();
  const avatarFileId = await seed.file({ content: WEBP, mimeType: "image/webp" });
  const colleague = await seed.employee({ avatarFileId });
  const ctx = signedIn(orm, { profiles: ["EMPLOYEE"], employeeId: anna.id });
  const employees = employeeServices(orm);

  await expect(employees.saveAvatar(ctx, { id: colleague.id, bytes: PNG })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(employees.removeAvatar(ctx, { id: colleague.id })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });

  expect(await employees.readEmployee(OWNER, colleague.id)).toMatchObject({ avatarFileId });
});

test("refuses a file that is no image and keeps the photo", async ({ orm, seed }) => {
  const avatarFileId = await seed.file({ content: WEBP, mimeType: "image/webp" });
  const anna = await seed.employee({ avatarFileId });
  const employees = employeeServices(orm);

  await expect(
    employees.saveAvatar(OWNER, { id: anna.id, bytes: Buffer.from("<svg/>") }),
  ).rejects.toMatchObject({
    code: "INVALID_INPUT",
    fieldErrors: [{ field: "avatar", code: "invalid" }],
  });

  expect(await employees.readEmployee(OWNER, anna.id)).toMatchObject({ avatarFileId });
});

test("refuses a photo for an employee who does not exist", async ({ orm }) => {
  const id = "00000000-0000-4000-8000-000000000000";

  await expect(employeeServices(orm).saveAvatar(OWNER, { id, bytes: PNG })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });

  expect(await storedFileIds(orm)).toEqual([]);
});

test("deletes the previous photo's file when a new one replaces it", async ({ orm, seed }) => {
  const avatarFileId = await seed.file({ content: WEBP, mimeType: "image/webp" });
  const anna = await seed.employee({ avatarFileId });

  const { employee } = await employeeServices(orm).saveAvatar(OWNER, { id: anna.id, bytes: PNG });

  expect(await storedFileIds(orm)).toEqual([employee!.avatarFileId]);
});

test("removes a photo with its file, and records nothing without one", async ({ orm, seed }) => {
  const avatarFileId = await seed.file({ content: WEBP, mimeType: "image/webp" });
  const anna = await seed.employee({ avatarFileId });
  const employees = employeeServices(orm);

  const removed = await employees.removeAvatar(OWNER, { id: anna.id });
  const again = await employees.removeAvatar(OWNER, { id: anna.id });

  expect(removed.employee).toMatchObject({ avatarFileId: null });
  expect(removed.historyLine).not.toBeNull();
  expect(again.historyLine).toBeNull();
  expect(await storedFileIds(orm)).toEqual([]);
});

test("keeps a replaced photo's file while another employee uses it", async ({ orm, seed }) => {
  const avatarFileId = await seed.file({ content: WEBP, mimeType: "image/webp" });
  const anna = await seed.employee({ avatarFileId });
  const ben = await seed.employee({ avatarFileId });
  const employees = employeeServices(orm);

  await employees.removeAvatar(OWNER, { id: anna.id });

  expect(await employees.readEmployee(OWNER, anna.id)).toMatchObject({ avatarFileId: null });
  expect(await employees.readEmployee(OWNER, ben.id)).toMatchObject({ avatarFileId });
  expect(await storedFileIds(orm)).toEqual([avatarFileId]);
});
