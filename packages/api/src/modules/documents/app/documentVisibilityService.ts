import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { documentRepository } from "../db";
import type { Document, EmployeeDocumentVisibility } from "../domain";
import { createDocumentAccess, type DocumentAccess } from "./documentAccess";
import { appendDocumentChange, documentVisibilityChanged } from "./documentHistory";
import { documentOf } from "./documentOf";
import { DOCUMENT_NOT_FOUND, refuseDocument } from "./documentRefusal";
import { refuseVisibilityOfCompanyDocument } from "./documentWrites";

/** Who sees one employee document, whatever its category's new files start with. */
export interface DocumentVisibilityService {
  choosesVisibility: DocumentAccess["choosesVisibility"];
  /** Changes who sees an employee's document; a company document follows its category. */
  setVisibility(
    ctx: SecurityContext,
    input: { id: string; visibility: EmployeeDocumentVisibility },
  ): Promise<Document>;
}

export function createDocumentVisibilityService({
  orm,
  transact,
  logger,
  clock = () => new Date(),
}: {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  clock?: () => Date;
}): DocumentVisibilityService {
  const access = createDocumentAccess({ orm, logger });
  return {
    choosesVisibility: (ctx) => access.choosesVisibility(ctx),

    setVisibility: async (ctx, { id, visibility }) => {
      const row = await access.readable(ctx, id);
      const ids = { documentId: row.id, employeeId: row.employeeId };
      if (row.employeeId === null) throw refuseVisibilityOfCompanyDocument(logger, ids);
      await access.requireVisibilityChoice(ctx, row.category, ids);
      const changed = await transact(async (tx) => {
        const updated = await documentRepository(tx).update(row.id, {
          visibility,
          updatedAt: clock(),
        });
        if (!updated) throw refuseDocument(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, ids);
        if (visibility !== row.visibility) {
          await appendDocumentChange(ctx, tx, row, documentVisibilityChanged(row, visibility));
        }
        return documentOf(updated);
      });
      logger.info({ ...ids, visibility }, "Document visibility changed");
      return changed;
    },
  };
}
