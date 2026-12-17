import { expect, test } from "vitest";
import { MANAGER_APPROVAL, OWNER_APPROVAL } from "@getbroccoli/sdk/approvals";

import { resolveApprovalAssignee } from "./assigneeRule";

test.for([
  {
    name: "the manager",
    candidates: { manager: "mia", owner: "olu", admin: "ada" },
    expected: { employeeId: "mia", note: null },
  },
  {
    name: "the owner when the requester has no manager",
    candidates: { manager: null, owner: "olu", admin: "ada" },
    expected: { employeeId: "olu", note: "assignee_is_owner_because_subject_has_no_manager" },
  },
  {
    name: "the owner when the requester is their own manager",
    candidates: { manager: "sam", owner: "olu", admin: "ada" },
    expected: { employeeId: "olu", note: "assignee_is_owner_because_requester_cannot_decide" },
  },
  {
    name: "another admin when the requester is the owner",
    candidates: { manager: null, owner: "sam", admin: "ada" },
    expected: { employeeId: "ada", note: "assignee_is_admin_because_requester_cannot_decide" },
  },
  {
    name: "the requester when nobody else can approve",
    candidates: { manager: null, owner: "sam", admin: null },
    expected: { employeeId: "sam", note: "assignee_is_requester_because_no_other_approver" },
  },
])("Manager approval goes to $name", ({ candidates, expected }) => {
  expect(
    resolveApprovalAssignee({
      processKey: MANAGER_APPROVAL,
      candidates: candidatesOf(candidates),
      requesterEmployeeId: "sam",
    }),
  ).toEqual(expected);
});

test.for([
  {
    name: "the owner",
    candidates: { manager: "mia", owner: "olu", admin: "ada" },
    expected: { employeeId: "olu", note: null },
  },
  {
    name: "another admin, never the manager, when the requester is the owner",
    candidates: { manager: "mia", owner: "sam", admin: "ada" },
    expected: { employeeId: "ada", note: "assignee_is_admin_because_requester_cannot_decide" },
  },
  {
    name: "the requester, never the manager, when nobody else can approve",
    candidates: { manager: "mia", owner: "sam", admin: null },
    expected: { employeeId: "sam", note: "assignee_is_requester_because_no_other_approver" },
  },
])("Owner approval goes to $name", ({ candidates, expected }) => {
  expect(
    resolveApprovalAssignee({
      processKey: OWNER_APPROVAL,
      candidates: candidatesOf(candidates),
      requesterEmployeeId: "sam",
    }),
  ).toEqual(expected);
});

test("leaves a custom process's assignee to its own rule", () => {
  expect(
    resolveApprovalAssignee({
      processKey: "acme.example.decide",
      candidates: candidatesOf({ manager: "sam", owner: "olu", admin: "ada" }),
      requesterEmployeeId: "sam",
    }),
  ).toBeNull();
});

function candidatesOf({
  manager,
  owner,
  admin,
}: {
  manager: string | null;
  owner: string | null;
  admin: string | null;
}) {
  return {
    subject: "sam",
    subjects_manager: manager,
    workspace_owner: owner,
    other_admin: admin,
    requester_can_sign_in: true,
  };
}
