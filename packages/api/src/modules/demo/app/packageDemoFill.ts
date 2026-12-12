import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type { Employee, Employees } from "@getbroccoli/sdk/employees";
import type { DemoPart } from "@getbroccoli/sdk/module";
import {
  type PermissionProfile,
  type ProfileDefinitions,
  PERMISSION_PROFILES,
  PrincipalSecurityContext,
  type SecurityContext,
} from "@getbroccoli/sdk/security";

import { claimPackageDemo } from "../../../core/sandboxes";
import { createEmployeeSetupService } from "../../employees";

/** A package's demo part, the id of the module that declares it, and the key its fill claims. */
export interface PackageDemoPart {
  moduleId: string;
  /** The module's journal table, or its id when it has no migrations. */
  key: string;
  demo: DemoPart;
  /** The permission profiles the module declares, the only ones its fill may give. */
  profileKeys?: readonly PermissionProfile[];
}

/** Fills each package's demo part once per sandbox database, at its first server start. */
export interface PackageDemoFillService {
  /** Claims and writes each part, beside demo people, in a transaction of its own. */
  fillOnce: () => Promise<void>;
}

export function createPackageDemoFill({
  transact,
  logger,
  employees,
  hasDemoPeople,
  parts,
  profileDefinitions,
}: {
  transact: Transact;
  logger: Logger;
  employees: Employees;
  /** Whether the database holds demo people, beside whom alone may sample data run. */
  hasDemoPeople: () => Promise<boolean>;
  parts: readonly PackageDemoPart[];
  /** The build's permission profiles, read late as module composition finishes after this service. */
  profileDefinitions?: () => ProfileDefinitions;
}): PackageDemoFillService {
  // Sandbox demo parts write as Broccoli, past the caller's scope.
  const system = PrincipalSecurityContext.system();
  const employeeSetup = createEmployeeSetupService();
  return {
    async fillOnce() {
      if (!(await hasDemoPeople())) {
        logger.debug(
          { moduleIds: parts.map(({ moduleId }) => moduleId) },
          "Module demo data kept: no demo people",
        );
        return;
      }
      // Before any fill transaction: reading people inside one would need another connection.
      const people = await readPeople(employees, system);
      for (const { moduleId, key, demo, profileKeys } of parts) {
        try {
          // One transaction per part: a fill that throws leaves its key unclaimed for the next start.
          const claimed = await transact(async (tx) => {
            const won = await claimPackageDemo(tx, [key]);
            if (won.size === 0) return false;
            const returned = await demo.fill(system, tx, people);
            const grants = demoGrants(returned, profileKeys ?? [], people);
            if (grants.length > 0) {
              const definitions = profileDefinitions?.() ?? PERMISSION_PROFILES;
              await employeeSetup.giveDemoProfiles(system, tx, grants, definitions);
            }
            return true;
          });
          if (claimed) logger.info({ moduleId }, "Module demo data written");
          else logger.debug({ moduleId }, "Module demo data kept");
        } catch (err) {
          logger.error({ err, moduleId }, "Module demo data not written");
        }
      }
    },
  };
}

/** The people page size when the fill reads the demo company's people before any fill transaction. */
const PEOPLE_PAGE_SIZE = 100;

async function readPeople(
  employees: Employees,
  ctx: SecurityContext,
): Promise<readonly Employee[]> {
  const people: Employee[] = [];
  let after: string | null = null;
  for (;;) {
    const page = await employees.list(ctx, { first: PEOPLE_PAGE_SIZE, after });
    people.push(...page.edges.map(({ node }) => node));
    if (!page.pageInfo.hasNextPage) return people;
    after = page.pageInfo.endCursor;
  }
}

/** The profiles the fill may give: those the module declares to the people it was given. */
function demoGrants(
  returned: unknown,
  profileKeys: readonly PermissionProfile[],
  people: readonly Employee[],
): readonly { employeeId: string; profile: PermissionProfile }[] {
  if (!Array.isArray(returned)) return [];
  const roster = new Set(people.map(({ id }) => id));
  const declared = new Map<string, PermissionProfile>(
    profileKeys.map((profile) => [profile, profile]),
  );
  return returned.flatMap((grant: unknown) => {
    if (!grant || typeof grant !== "object" || !("employeeId" in grant) || !("profile" in grant)) {
      return [];
    }
    const { employeeId, profile } = grant;
    if (typeof employeeId !== "string" || !roster.has(employeeId) || typeof profile !== "string") {
      return [];
    }
    const key = declared.get(profile);
    return key ? [{ employeeId, profile: key }] : [];
  });
}
