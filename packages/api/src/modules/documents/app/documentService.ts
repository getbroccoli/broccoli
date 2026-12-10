import { ApplicationError, invalidInput, parseUuid, type Logger } from "@getbroccoli/sdk";
import { isForeignKeyViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";
import { createRecordHistoryService } from "../../../core/records";
import type { FieldChange } from "@getbroccoli/sdk/records";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { FileStorageService, StoredFile, UploadedFile } from "../../../core/files";
import { isInRecordScope, type SecurityContext } from "@getbroccoli/sdk/security";

import {
  checkDocumentType,
  documentNameOf,
  downloadNameOf,
  opensInline,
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
import { createDocumentAccess } from "./documentAccess";
import { DOCUMENT_NOT_FOUND, logDocumentRefusal, refuseDocument } from "./documentRefusal";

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
  /** Every employee category the caller reads for this employee with its documents, newest first; null when none. */
  listFor(ctx: SecurityContext, employeeId: string): Promise<EmployeeDocuments | null>;
  rename(ctx: SecurityContext, input: RenameDocumentInput): Promise<Document>;
  move(ctx: SecurityContext, input: MoveDocumentInput): Promise<Document>;
  /** Deletes the document and its bytes; returns its id. */
  delete(ctx: SecurityContext, id: string): Promise<string>;
  /** The document's bytes, named as the browser saves them, or null when the caller may not read it. */
  readDownload(ctx: SecurityContext, id: string): Promise<(StoredFile & { name: string }) | null>;
}

export interface DocumentServiceDependencies {
  orm: Orm;
  transact: Transact;
  logger: Logger;
  /** The employees handle: an add is checked against an employee the caller may read. */
  employees: Employees;
  files: Pick<FileStorageService, "storeFile" | "deleteFiles" | "readFile">;
  clock?: () => Date;
}

const EMPLOYEE_NOT_FOUND = "Employee not found.";

const history = createRecordHistoryService();

export function createDocumentService(dependencies: DocumentServiceDependencies): DocumentService {
  const { orm, transact, logger, employees, files, clock = () => new Date() } = dependencies;
  const access = createDocumentAccess({ orm, logger });

  async function authorizeAdd(
    ctx: SecurityContext,
    employeeId: string,
    category: string,
  ): Promise<void> {
    const employee = parseUuid(employeeId);
    await access.requireCreate(ctx, employeeId, category);
    if (!employee || (await employees.read(ctx, [employee])).size === 0) {
      throw refuseDocument(logger, "NOT_FOUND", EMPLOYEE_NOT_FOUND, { employeeId });
    }
    await employeeCategory(orm, category, logger);
  }

  const listEmployeeCategories = () => employeeCategories(orm);

  return {
    authorizeAdd,
    listEmployeeCategories,

    add: async (ctx, { employeeId, category, fileName, name, bytes }) => {
      await authorizeAdd(ctx, employeeId, category);
      // Reading a body takes time, so the right is checked again before the transaction opens; the
      // file's type and contents are checked before it too.
      const uploaded = checkedDocument(fileName, bytes, logger);
      const documentName = documentNameOf(name ?? uploaded.name);
      const { name: categoryName } = await employeeCategory(orm, category, logger);
      await access.requireCreate(ctx, employeeId, category);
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
        const addedDocument = documentOf(row);
        await appendDocumentChange(ctx, tx, employeeId, documentAdded(addedDocument, categoryName));
        return addedDocument;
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
      const [categories, readScopes, createScopes] = await Promise.all([
        listEmployeeCategories(),
        access.categoryScopes(ctx, "read"),
        access.categoryScopes(ctx, "create"),
      ]);
      const reached = categories.filter(({ key }) =>
        isInRecordScope(readScopes.get(key) ?? "none", employeeId),
      );
      if (reached.length === 0) return null;
      const rows = await documentRepository(orm).findByEmployee(
        employeeId,
        reached.map(({ key }) => key),
      );
      const byCategory = new Map(reached.map((category) => [category.key, [] as Document[]]));
      for (const row of rows) byCategory.get(row.category)?.push(documentOf(row));
      return {
        categories: reached.map((category) => ({
          category,
          documents: byCategory.get(category.key)!,
        })),
        canAdd: categories.some(({ key }) =>
          isInRecordScope(createScopes.get(key) ?? "none", employeeId),
        ),
      };
    },

    rename: async (ctx, { id, name }) => {
      const row = await access.readable(ctx, id);
      await access.requireChange(ctx, "update", row);
      const newName = documentNameOf(name);
      const updatedAt = clock();
      const renamed = await transact(async (tx) => {
        const updated = await documentRepository(tx).update(row.id, { name: newName, updatedAt });
        if (!updated) {
          throw refuseDocument(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, { documentId: row.id });
        }
        await appendDocumentChange(ctx, tx, row.employeeId, documentRenamed(row, newName));
        return documentOf(updated);
      });
      logger.info({ documentId: renamed.id, employeeId: renamed.employeeId }, "Document renamed");
      return renamed;
    },

    move: async (ctx, { id, category }) => {
      const row = await access.readable(ctx, id);
      const oldCategoryName = await categoryName(orm, row.category);
      const { name: newCategoryName } = await employeeCategory(orm, category, logger);
      await access.requireChange(ctx, "update", row, category);
      const changes = documentMoved(row, oldCategoryName, newCategoryName);
      const updatedAt = clock();
      const moved = await transact(async (tx) => {
        const updated = await documentRepository(tx).update(row.id, { category, updatedAt });
        if (!updated) {
          throw refuseDocument(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, { documentId: row.id });
        }
        await appendDocumentChange(ctx, tx, row.employeeId, changes);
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
      const row = await access.readable(ctx, id);
      await access.requireChange(ctx, "delete", row);
      const categoryNameOfRow = await categoryName(orm, row.category);
      await transact(async (tx) => {
        const deleted = await documentRepository(tx).delete(row.id);
        if (!deleted) {
          throw refuseDocument(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, { documentId: row.id });
        }
        await files.deleteFiles(tx, [deleted.fileId]);
        await appendDocumentChange(
          ctx,
          tx,
          row.employeeId,
          documentDeleted(row, categoryNameOfRow),
        );
      });
      logger.info(
        { documentId: row.id, employeeId: row.employeeId, category: row.category },
        "Document deleted",
      );
      return row.id;
    },

    readDownload: async (ctx, id) => {
      const row = await access.findReadable(ctx, id);
      if (!row) return null;
      const file = await files.readFile(orm, row.fileId);
      if (!file) {
        logDocumentRefusal(logger, "NOT_FOUND", { documentId: row.id });
        return null;
      }
      logger.info(
        { documentId: row.id, employeeId: row.employeeId, inline: opensInline(row.mimeType) },
        "Document downloaded",
      );
      return { ...file, name: downloadNameOf(row.name, row.mimeType) };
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
    throw refuseDocument(logger, "NOT_FOUND", EMPLOYEE_NOT_FOUND, {
      employeeId: newDocument.employeeId,
    });
  }
}

/** Appends the change to the employee's history: a document's history is the employee's line. */
async function appendDocumentChange(
  ctx: SecurityContext,
  tx: Tx,
  employeeId: string,
  changes: FieldChange[],
): Promise<void> {
  await history.append(ctx, tx, {
    recordType: "employee",
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [{ recordId: employeeId, changes }],
  });
}

/** The employee document categories in display order, without the company's. */
async function employeeCategories(orm: Orm): Promise<DocumentCategory[]> {
  const categories = await documentRepository(orm).findCategories();
  return categories
    .filter(({ kind }) => kind === "EMPLOYEE_DOCUMENTS")
    .map(({ key, name }) => ({ key, name }));
}

/** The employee document category with this key, or INVALID_INPUT on the `category` field. */
async function employeeCategory(orm: Orm, key: string, logger: Logger) {
  const category = await documentRepository(orm).findCategory(key);
  if (!category || category.kind !== "EMPLOYEE_DOCUMENTS") {
    logDocumentRefusal(logger, "INVALID_INPUT", { field: "category" });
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
      logDocumentRefusal(logger, "INVALID_INPUT", { field: error.fieldErrors[0]!.field });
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
