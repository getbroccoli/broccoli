import { ApplicationError, invalidInput, parseUuid, type Logger } from "@getbroccoli/sdk";
import { isForeignKeyViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";
import { createRecordHistoryService } from "../../../core/records";
import type { FileStorageService, UploadedFile } from "../../../core/files";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { employeeRepository } from "../../employees/db";
import {
  checkDocumentType,
  documentNameOf,
  downloadNameOf,
  type Document,
  type DocumentCategory,
} from "../domain";
import {
  DOCUMENTS_EMPLOYEE_FOREIGN_KEY,
  documentRepository,
  type DocumentRow,
  type NewDocument,
} from "../db";
import { documentAdded, documentDeleted, documentMoved, documentRenamed } from "./documentHistory";
import { canRead, readableDocument, refuse, requireChange, requireCreate } from "./documentAccess";

/** A document's bytes, named as the browser saves them. */
export interface DocumentDownload {
  name: string;
  mimeType: string;
  content: Buffer;
}

/** An employee's documents by category, and whether the caller may add one. */
export interface EmployeeDocuments {
  categories: { category: DocumentCategory; documents: Document[] }[];
  canAdd: boolean;
}

export interface AddDocumentInput {
  employeeId: string;
  category: string;
  fileName: string;
  /** Defaults to the file's own name. */
  name?: string;
  bytes: Buffer;
}

export interface RenameDocumentInput {
  id: string;
  name: string;
}

export interface MoveDocumentInput {
  id: string;
  category: string;
}

/** Reading and changing an employee's documents, each checked against the document's employee. */
export interface DocumentService {
  /**
   * The checks an add must pass before its body is read: the create grant there, the employee's
   * existence and an employee document category. FORBIDDEN, NOT_FOUND or INVALID_INPUT.
   */
  authorizeAdd(ctx: SecurityContext, employeeId: string, category: string): Promise<void>;
  /** Adds a checked file in one transaction with its row and its employee's history line. */
  add(ctx: SecurityContext, input: AddDocumentInput): Promise<Document>;
  /** Every employee document category in display order, empty ones included, the same for every caller. */
  listEmployeeCategories(): Promise<DocumentCategory[]>;
  /** Every employee category with its documents, newest first, or null when the caller may read none. */
  listFor(ctx: SecurityContext, employeeId: string): Promise<EmployeeDocuments | null>;
  rename(ctx: SecurityContext, input: RenameDocumentInput): Promise<Document>;
  move(ctx: SecurityContext, input: MoveDocumentInput): Promise<Document>;
  /** Deletes the document and its bytes; returns its id. */
  delete(ctx: SecurityContext, id: string): Promise<string>;
  /** The document's bytes, or null whenever the caller may not read it. */
  readDownload(ctx: SecurityContext, id: string): Promise<DocumentDownload | null>;
}

export interface DocumentServiceDependencies {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  files: Pick<FileStorageService, "storeFile" | "deleteFiles" | "readFile">;
  clock?: () => Date;
}

const DOCUMENT_NOT_FOUND = "Document not found.";
const EMPLOYEE_NOT_FOUND = "Employee not found.";

export function createDocumentService(dependencies: DocumentServiceDependencies): DocumentService {
  const { orm, transact, logger, files, clock = () => new Date() } = dependencies;
  const history = createRecordHistoryService();
  const documents = () => documentRepository(orm);

  async function authorizeAdd(
    ctx: SecurityContext,
    employeeId: string,
    category: string,
  ): Promise<void> {
    const employee = parseUuid(employeeId);
    await requireCreate(ctx, employeeId, logger);
    if (!employee || !(await employeeRepository(orm).findById(employee))) {
      throw refuse(logger, "NOT_FOUND", EMPLOYEE_NOT_FOUND, { employeeId });
    }
    await employeeCategory(orm, category, logger);
  }

  const listEmployeeCategories = () => documentRepository(orm).findEmployeeCategories();

  return {
    authorizeAdd,
    listEmployeeCategories,

    add: async (ctx, { employeeId, category, fileName, name, bytes }) => {
      await authorizeAdd(ctx, employeeId, category);
      // The type and contents are checked before the transaction opens, as the right is again.
      const uploaded = checkedDocument(fileName, bytes, logger);
      const documentName = documentNameOf(name ?? uploaded.name);
      const { name: categoryName } = await employeeCategory(orm, category, logger);
      await requireCreate(ctx, employeeId, logger);
      const now = clock();
      const added = await transact(async (tx) => {
        const fileId = await files.storeFile(tx, { content: bytes, mimeType: uploaded.mimeType });
        const row = await insertDocument(
          tx,
          {
            employeeId,
            category,
            name: documentName,
            fileId,
            sizeBytes: bytes.length,
            mimeType: uploaded.mimeType,
            addedByEmployeeId: addedBy(ctx),
            addedAt: now,
            updatedAt: now,
          },
          logger,
        );
        await history.append(ctx, tx, {
          recordType: "employee",
          operation: "UPDATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [
            {
              recordId: employeeId,
              changes: documentAdded(documentOf(row), categoryName),
            },
          ],
        });
        return documentOf(row);
      });
      logger.info(
        {
          documentId: added.id,
          employeeId,
          category,
          sizeBytes: added.sizeBytes,
          mimeType: added.mimeType,
        },
        "Document added",
      );
      return added;
    },

    listFor: async (ctx, employeeId) => {
      const [read, create] = await Promise.all([
        ctx.recordScope("document", "read"),
        ctx.recordScope("document", "create"),
      ]);
      if (!isInRecordScope(read, employeeId)) return null;
      const [categories, rows] = await Promise.all([
        listEmployeeCategories(),
        documents().findByEmployee(employeeId),
      ]);
      const byCategory = new Map(categories.map((category) => [category.key, [] as Document[]]));
      for (const row of rows) byCategory.get(row.category)?.push(documentOf(row));
      return {
        categories: categories.map((category) => ({
          category,
          documents: byCategory.get(category.key)!,
        })),
        canAdd: isInRecordScope(create, employeeId),
      };
    },

    rename: async (ctx, { id, name }) => {
      const row = await readableDocument(ctx, id, orm, logger);
      await requireChange(ctx, "update", row, logger);
      const newName = documentNameOf(name);
      const updatedAt = clock();
      const renamed = await transact(async (tx) => {
        const updated = await documentRepository(tx).update(row.id, { name: newName, updatedAt });
        if (!updated) throw refuse(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, { documentId: row.id });
        await history.append(ctx, tx, {
          recordType: "employee",
          operation: "UPDATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [{ recordId: row.employeeId, changes: documentRenamed(row, newName) }],
        });
        return documentOf(updated);
      });
      logger.info({ documentId: renamed.id, employeeId: renamed.employeeId }, "Document renamed");
      return renamed;
    },

    move: async (ctx, { id, category }) => {
      const row = await readableDocument(ctx, id, orm, logger);
      await requireChange(ctx, "update", row, logger);
      const oldCategoryName = await categoryName(orm, row.category);
      const { name: newCategoryName } = await employeeCategory(orm, category, logger);
      const updatedAt = clock();
      const moved = await transact(async (tx) => {
        const updated = await documentRepository(tx).update(row.id, { category, updatedAt });
        if (!updated) throw refuse(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, { documentId: row.id });
        await history.append(ctx, tx, {
          recordType: "employee",
          operation: "UPDATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [
            {
              recordId: row.employeeId,
              changes: documentMoved(row, oldCategoryName, newCategoryName),
            },
          ],
        });
        return documentOf(updated);
      });
      logger.info(
        {
          documentId: moved.id,
          employeeId: moved.employeeId,
          fromCategory: row.category,
          toCategory: category,
        },
        "Document moved",
      );
      return moved;
    },

    delete: async (ctx, id) => {
      const row = await readableDocument(ctx, id, orm, logger);
      await requireChange(ctx, "delete", row, logger);
      const categoryNameOfRow = await categoryName(orm, row.category);
      await transact(async (tx) => {
        const deleted = await documentRepository(tx).delete(row.id);
        if (!deleted) throw refuse(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, { documentId: row.id });
        await files.deleteFiles(tx, [deleted.fileId]);
        await history.append(ctx, tx, {
          recordType: "employee",
          operation: "UPDATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [
            {
              recordId: row.employeeId,
              changes: documentDeleted(row, categoryNameOfRow),
            },
          ],
        });
      });
      logger.info(
        { documentId: row.id, employeeId: row.employeeId, category: row.category },
        "Document deleted",
      );
      return row.id;
    },

    readDownload: async (ctx, id) => {
      const parsed = parseUuid(id);
      const row = parsed ? await documents().findById(parsed) : null;
      if (!row || row.employeeId === null || !(await canRead(ctx, row.employeeId))) {
        logger.warn({ reason: "NOT_FOUND", documentId: parsed ?? undefined }, "Document refused");
        return null;
      }
      const file = await files.readFile(orm, row.fileId);
      if (!file) {
        logger.warn({ reason: "NOT_FOUND", documentId: row.id }, "Document refused");
        return null;
      }
      return {
        name: downloadNameOf(row.name, row.mimeType),
        mimeType: row.mimeType,
        content: file.content,
      };
    },
  };
}

/**
 * Inserts the checked document; an employee deleted between the checks and the insert answers the
 * not found refusal, which rolls the stored file back with the transaction.
 */
async function insertDocument(
  tx: Tx,
  newDocument: NewDocument,
  logger: Logger,
): Promise<DocumentRow> {
  try {
    return await documentRepository(tx).insert(newDocument);
  } catch (error) {
    if (!isForeignKeyViolation(error, DOCUMENTS_EMPLOYEE_FOREIGN_KEY)) throw error;
    throw refuse(logger, "NOT_FOUND", EMPLOYEE_NOT_FOUND, { employeeId: newDocument.employeeId });
  }
}

/** The employee document category with this key, or INVALID_INPUT on the `category` field. */
async function employeeCategory(orm: Orm, key: string, logger: Logger) {
  const category = await documentRepository(orm).findCategory(key);
  if (!category || category.kind !== "EMPLOYEE_DOCUMENTS") {
    logger.warn({ reason: "INVALID_INPUT", field: "category" }, "Document refused");
    throw invalidInput([{ field: "category", code: "unknown_category" }]);
  }
  return category;
}

async function categoryName(orm: Orm, key: string): Promise<string> {
  return (await documentRepository(orm).findCategory(key))?.name ?? key;
}

/** A checked upload, or its refusal: an invalid file logs its field, never its name (RULE31). */
function checkedDocument(fileName: unknown, bytes: Buffer, logger: Logger): UploadedFile {
  try {
    return checkDocumentType(fileName, bytes);
  } catch (error) {
    if (error instanceof ApplicationError && error.fieldErrors.length > 0) {
      logger.warn({ reason: error.code, field: error.fieldErrors[0]!.field }, "Document refused");
    }
    throw error;
  }
}

/** Who added the document: the signed-in user's employee, also when they act as someone else. */
function addedBy(ctx: SecurityContext): string | null {
  return ctx.actor?.employeeId ?? ctx.user?.employeeId ?? null;
}

/** The document as the service returns it, without the stored file id or a status nothing sets yet. */
function documentOf(row: DocumentRow): Document {
  return {
    id: row.id,
    employeeId: row.employeeId!,
    category: row.category,
    name: row.name,
    sizeBytes: row.sizeBytes,
    mimeType: row.mimeType,
    addedByEmployeeId: row.addedByEmployeeId,
    addedAt: row.addedAt,
    updatedAt: row.updatedAt,
  };
}
