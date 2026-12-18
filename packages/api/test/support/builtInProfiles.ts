import type { StoredGrant } from "../../src/core/security";

type GridGrant = Omit<StoredGrant, "key">;

/** Employee's code grants as the editor's grid saves them: one grant per row and column kind, in grid order. */
export const EMPLOYEE_GRID: GridGrant[] = [
  {
    object: "employee",
    actions: ["update"],
    scope: "self",
    fields: ["firstName", "lastName", "avatar"],
  },
  { object: "employee", actions: ["act_as"], scope: "direct_reports" },
  {
    object: "employee",
    actions: ["update"],
    scope: "all_reports",
    fields: ["jobTitle", "firstName", "lastName", "avatar"],
  },
  { object: "employee", actions: ["read"], scope: "all" },
  { object: "working_pattern", actions: ["read"], scope: "self" },
  { object: "working_pattern", actions: ["read"], scope: "all_reports" },
  { object: "time_off", actions: ["read", "delete"], scope: "self" },
  { object: "time_off", actions: ["create"], scope: "self" },
  { object: "time_off", actions: ["read"], scope: "all_reports" },
  {
    object: "document",
    actions: ["read"],
    scope: "self",
    onlyRecords: {
      category: [
        "contract",
        "payslips",
        "fit_notes",
        "certificates",
        "performance_review",
        "other",
        "policies",
        "handbook",
      ],
    },
  },
  {
    object: "document",
    actions: ["read"],
    scope: "all_reports",
    onlyRecords: { category: ["certificates", "performance_review"] },
  },
  { object: "bank_account", actions: ["read", "update"], scope: "self" },
];

/** Employee's grid with All reports Edit unticked: managers no longer edit their reports. */
export const EMPLOYEE_GRID_WITHOUT_REPORTS_EDIT: GridGrant[] = EMPLOYEE_GRID.filter(
  (grant) => !(grant.object === "employee" && grant.scope === "all_reports"),
);
