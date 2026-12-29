import type { Orm } from "@getbroccoli/sdk/db";
import {
  MANAGER_APPROVAL,
  OWNER_APPROVAL,
  type ApprovalProcessKey,
} from "@getbroccoli/sdk/approvals";

import {
  ADMIN,
  approvalRequest,
  observeApprovals,
  test,
  expect,
  type TestSeed,
} from "#test/support";

test("an owner's request goes to the earliest added admin when the owner has no manager", async ({
  orm,
  seed,
}) => {
  const sam = await ownerEmployee(seed);
  const ada = await admin(seed, "Ada");
  await admin(seed, "Ben");

  const step = await requestedStep(orm, sam.id, MANAGER_APPROVAL);

  expect(step).toMatchObject({
    assigneeNote: "assignee_is_admin_because_requester_cannot_decide",
    task: { assigneeEmployeeId: ada.id },
  });
});

test("a sole owner's request comes back to them when nobody else can approve", async ({
  orm,
  seed,
}) => {
  const sam = await ownerEmployee(seed);

  const step = await requestedStep(orm, sam.id, MANAGER_APPROVAL);

  expect(step).toMatchObject({
    assigneeNote: "assignee_is_requester_because_no_other_approver",
    task: { assigneeEmployeeId: sam.id, status: "to_do" },
  });
});

test("an owner's Owner approval goes to another admin, never to their manager", async ({
  orm,
  seed,
}) => {
  const sam = await ownerEmployee(seed);
  const mia = await seed.employee({ firstName: "Mia" });
  await seed.manager(sam.id, mia.id);
  const ada = await admin(seed, "Ada");

  const step = await requestedStep(orm, sam.id, OWNER_APPROVAL);

  expect(step).toMatchObject({
    assigneeNote: "assignee_is_admin_because_requester_cannot_decide",
    task: { assigneeEmployeeId: ada.id },
  });
});

async function requestedStep(orm: Orm, requesterId: string, key: ApprovalProcessKey) {
  const { approvals, processes, transact } = observeApprovals(orm);
  const request = { ...approvalRequest(requesterId), approvalProcessKey: key };
  await transact((tx) => approvals.trusted(tx).requestApproval(request));
  const [run] = await processes.listRuns(ADMIN, key);
  return (await processes.readRun(ADMIN, run!.id)).steps[0];
}

async function ownerEmployee(seed: TestSeed) {
  const owner = await seed.owner();
  return seed.employee({ firstName: "Sam", userId: owner.user!.userId });
}

async function admin(seed: TestSeed, firstName: string) {
  const user = await seed.user({
    email: `${firstName.toLowerCase()}@example.com`,
    permissionProfiles: ["ADMIN"],
  });
  return seed.employee({ firstName, userId: user.id });
}
