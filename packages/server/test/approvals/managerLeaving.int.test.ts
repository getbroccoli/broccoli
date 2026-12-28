import { expect, leaveRequestSetup, seedEmploymentEnd, signedIn, test } from "#test/support";

test.for(["Priya", "the owner"])(
  "sends Ana's new time off request to %s the day after Sam leaves",
  async (approver, { orm, seed }) => {
    const owner = await seed.owner();
    const ownerEmployee = await seed.employee({ userId: owner.user!.userId });
    const sam = await seed.employee({ firstName: "Sam" });
    const ana = await seed.employee({ firstName: "Ana" });
    await seed.manager(ana.id, sam.id);
    let expected = ownerEmployee;
    if (approver === "Priya") {
      const priya = await seed.employee({ firstName: "Priya" });
      await seed.manager(sam.id, priya.id);
      expected = priya;
    }
    await seedEmploymentEnd(orm, sam.id, "2026-06-30");
    const { requests, tasks, input } = await leaveRequestSetup(orm, seed, { today: "2026-07-01" });
    const requester = signedIn(orm, { employeeId: ana.id, profiles: ["EMPLOYEE"] });

    const request = await requests.requestTimeOff(requester, { ...input, employeeId: ana.id });

    expect((await tasks.listMyTasks(requester)).waitingOnOthers).toMatchObject([
      { record: { recordType: "time_off", recordId: request.id }, assigneeEmployeeId: expected.id },
    ]);
  },
);
