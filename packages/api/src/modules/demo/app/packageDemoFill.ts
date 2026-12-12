import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type { Employee, Employees } from "@getbroccoli/sdk/employees";
import type { DemoPart } from "@getbroccoli/sdk/module";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";

import { claimPackageDemo } from "../../../core/sandboxes";

/** A package's demo part and the id of the module that declares it. */
export interface PackageDemoPart {
  moduleId: string;
  demo: DemoPart;
}

/** Fills each package's demo part once per sandbox database, at its first server start. */
export interface PackageDemoFillService {
  /** Claims the fill of the modules new to this database, then writes each won part in its own transaction. */
  fillOnce: () => Promise<void>;
}

export function createPackageDemoFill({
  transact,
  logger,
  employees,
  parts,
}: {
  transact: Transact;
  logger: Logger;
  employees: Employees;
  parts: readonly PackageDemoPart[];
}): PackageDemoFillService {
  // Sandbox demo parts write as Broccoli, past the caller's scope.
  const system = PrincipalSecurityContext.system();
  return {
    async fillOnce() {
      const claimed = await transact((tx) =>
        claimPackageDemo(
          tx,
          parts.map(({ moduleId }) => moduleId),
        ),
      );
      if (claimed.size === 0) {
        logger.debug({ moduleIds: parts.map(({ moduleId }) => moduleId) }, "Module demo data kept");
        return;
      }
      // Before any fill transaction: reading people inside one would need another connection.
      const people = await readPeople(employees, system);
      for (const { moduleId, demo } of parts) {
        if (!claimed.has(moduleId)) continue;
        try {
          await transact((tx) => demo.fill(system, tx, people));
          logger.info({ moduleId }, "Module demo data written");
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
