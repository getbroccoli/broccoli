import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type { Employee, Employees } from "@getbroccoli/sdk/employees";
import type { DemoPart } from "@getbroccoli/sdk/module";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";

import { claimPackageDemo } from "../../../core/sandboxes";

/** A package's demo part, the id of the module that declares it, and the key its fill claims. */
export interface PackageDemoPart {
  moduleId: string;
  /** The module's journal table, or its id when it has no migrations. */
  key: string;
  demo: DemoPart;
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
}: {
  transact: Transact;
  logger: Logger;
  employees: Employees;
  /** Whether the database holds demo people, beside whom alone may sample data run. */
  hasDemoPeople: () => Promise<boolean>;
  parts: readonly PackageDemoPart[];
}): PackageDemoFillService {
  // Sandbox demo parts write as Broccoli, past the caller's scope.
  const system = PrincipalSecurityContext.system();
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
      for (const { moduleId, key, demo } of parts) {
        try {
          // One transaction per part: a fill that throws leaves its key unclaimed for the next start.
          const claimed = await transact(async (tx) => {
            const won = await claimPackageDemo(tx, [key]);
            if (won.size === 0) return false;
            await demo.fill(system, tx, people);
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
