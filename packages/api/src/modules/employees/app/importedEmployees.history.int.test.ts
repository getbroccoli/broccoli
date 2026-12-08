import {
  employeeSetup,
  expect,
  lockWait,
  OWNER,
  permissionProfileService,
  recordHistory,
  seedOwnWeek,
  test,
  termsPublishService,
  workingPatternService,
} from "#test/support";
import { workingPatternRepository } from "../db";

test("deleting all employees purges working pattern history", async ({ orm, seed, transact }) => {
  const employee = await seed.employee();
  const patterns = workingPatternService(orm);
  const termsId = await seed.defaultTermsId();
  const [assignment] = await workingPatternRepository(orm).findAssignments({ termsIds: [termsId] });
  await seedOwnWeek(orm, {
    employeeId: employee.id,
    versionId: assignment!.versionId,
    startDate: "2026-01-01",
  });
  const draft = await patterns.saveWorkingPattern(OWNER, {
    termsId,
    minutes: [480, 480, 480, 480, 0, 0, 0],
    bankHolidayCalendar: "scotland",
  });
  await termsPublishService(orm).publishTerms(OWNER, {
    termsId,
    versions: [{ id: draft.id, revision: draft.revision }],
    startDate: "2026-06-01",
    owners: [{ employeeId: employee.id }],
  });
  expect((await recordHistory.read(orm, "working_pattern", employee.id, {})).edges).toHaveLength(1);

  await transact((tx) => employeeSetup.deleteAllEmployees(OWNER, tx));

  expect((await recordHistory.read(orm, "working_pattern", employee.id, {})).edges).toEqual([]);
});

test("deleting all employees purges profile history from a concurrent rename", async ({
  orm,
  transact,
}) => {
  const service = permissionProfileService(orm);
  const profile = await service.createProfile(OWNER, { label: "HR" });
  const wait = lockWait(orm);
  const renaming = permissionProfileService(orm, { transact: wait.beforeCommit(transact) });

  const [renamed, reset] = await wait.during(
    renaming.saveProfile(OWNER, {
      key: profile.key,
      updatedAt: profile.updatedAt,
      label: "People ops",
    }),
    () => transact((tx) => employeeSetup.deleteAllEmployees(OWNER, tx)),
  );

  expect(renamed).toMatchObject({ status: "fulfilled" });
  expect(reset).toMatchObject({ status: "fulfilled" });
  expect((await service.readProfileHistory(OWNER, { key: profile.key })).edges).toEqual([]);
});
