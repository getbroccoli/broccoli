import {
  PrincipalSecurityContext,
  type EmployeeDirectory,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import { assembleProfiles } from "../../src/core/security";
import type { DeclaringModule } from "./testProfiles";

export const emptyEmployeeDirectory: EmployeeDirectory = {
  employeeIdOfUser: () => Promise.resolve(null),
  managersAbove: () => Promise.resolve(new Map()),
  reportsBelow: () => Promise.resolve([]),
  ownersEmployeeId: () => Promise.resolve(null),
  usersOfEmployees: () => Promise.resolve(new Map()),
};

/** The admin and owner a build with these module declarations has, as the composition assembles them. */
export function assembledContexts(modules: readonly DeclaringModule[]): {
  ADMIN: SecurityContext;
  OWNER: SecurityContext;
} {
  const profiles = assembleProfiles(modules, []);
  return {
    ADMIN: PrincipalSecurityContext.user(
      {
        userId: "test-admin",
        email: "admin@example.com",
        isOwner: false,
        permissionProfiles: ["EMPLOYEE", "ADMIN"],
        employeeId: null,
      },
      emptyEmployeeDirectory,
      { profiles },
    ),
    OWNER: PrincipalSecurityContext.user(
      {
        userId: "test-owner",
        email: "owner@example.com",
        isOwner: true,
        permissionProfiles: ["EMPLOYEE", "OWNER"],
        employeeId: null,
      },
      emptyEmployeeDirectory,
      { profiles },
    ),
  };
}

export const OWNER = PrincipalSecurityContext.user(
  {
    userId: "test-owner",
    email: "owner@example.com",
    isOwner: true,
    permissionProfiles: ["EMPLOYEE", "OWNER"],
    employeeId: null,
  },
  emptyEmployeeDirectory,
);

export const ADMIN = PrincipalSecurityContext.user(
  {
    userId: "test-admin",
    email: "admin@example.com",
    isOwner: false,
    permissionProfiles: ["EMPLOYEE", "ADMIN"],
    employeeId: null,
  },
  emptyEmployeeDirectory,
);

export const EMPLOYEE = PrincipalSecurityContext.user(
  {
    userId: "test-user",
    email: "user@example.com",
    isOwner: false,
    permissionProfiles: ["EMPLOYEE"],
    employeeId: null,
  },
  emptyEmployeeDirectory,
);

export const SYSTEM = PrincipalSecurityContext.system();
export const SETUP_HOLDER = PrincipalSecurityContext.setupHolder();
export const SETUP_EXTERNAL_AGENT =
  PrincipalSecurityContext.setupExternalAgent("test-agent-session");
