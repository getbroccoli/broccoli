import { ApplicationError, invalidInput, parseUuid, type Logger } from "@getbroccoli/sdk";
import { isForeignKeyViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";
import { createRecordHistoryService } from "../../../core/records";
import type { FieldChange } from "@getbroccoli/sdk/records";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { FileStorageService, StoredFile, UploadedFile } from "../../../core/files";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  checkDocumentType,
  COMPANY_DOCUMENT_SUBJECT,
  documentNameOf,
  downloadNameOf,
  opensInline,
  type Document,
  type DocumentCategory,
} from "../domain";
import {
  DOCUMENTS_CATEGORY_FOREIGN_KEY,
  DOCUMENTS_EMPLOYEE_FOREIGN_KEY,
  documentRepository,
  type DocumentRow,
  type NewDocument,
} from "../db";
import { documentAdded, documentDeleted, documentMoved, documentRenamed } from "./documentHistory";
import { createDocumentAccess } from "./documentAccess";
import {
  companyCategories,
  createDocumentListing,
  employeeCategories,
  listDocumentSections,
  type DocumentListing,
  type DocumentSections,
} from "./documentList";
import { documentOf } from "./documentOf";
import { DOCUMENT_NOT_FOUND, logDocumentRefusal, refuseDocument } from "./documentRefusal";

/** An employee's documents by category, and whether the caller may add one. */
export type EmployeeDocuments = DocumentSections;

/** The company's documents by category, and whether the caller may add one. */
export type CompanyDocuments = DocumentSections;

export interface AddDocumentInput {
  /** Null for a company document. */
  employeeId: string | null;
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

/** Reading and changing an employee's or the company's documents, each checked against its category. */
export interface DocumentService extends DocumentListing {
  /**
   * The checks an add must pass before its body is read: the create grant there, the employee's
   * existence when it is about one, and a category of the right kind. FORBIDDEN, NOT_FOUND or
   * INVALID_INPUT.
   */
  authorizeAdd(ctx: SecurityContext, employeeId: string | null, category: string): Promise<void>;
  /** Adds a checked file in one transaction with its row and its history line. */
  add(ctx: SecurityContext, input: AddDocumentInput): Promise<Document>;
  /** Every document category of both kinds in display order, empty ones included, the same for every caller. */
  listAllCategories(): Promise<DocumentCategory[]>;
  /** Every employee category the caller reads for this employee with its documents, newest first; null when none. */
  listFor(ctx: SecurityContext, employeeId: string): Promise<EmployeeDocuments | null>;
  /** Every company category the caller reads with its documents, newest first; null when none. */
  listCompanyDocuments(ctx: SecurityContext): Promise<CompanyDocuments | null>;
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
  const listing = createDocumentListing({ orm, access, logger });

  async function authorizeAdd(
    ctx: SecurityContext,
    employeeId: string | null,
    category: string,
  ): Promise<void> {
    await access.requireCreate(ctx, employeeId, category);
    if (employeeId !== null) {
      const employee = parseUuid(employeeId);
      if (!employee || (await employees.read(ctx, [employee])).size === 0) {
        throw refuseDocument(logger, "NOT_FOUND", EMPLOYEE_NOT_FOUND, { employeeId });
      }
    }
    await categoryFor(orm, category, employeeId, logger);
  }

  const listAllCategories = async () =>
    (await documentRepository(orm).findCategories()).map(({ key, name }) => ({ key, name }));

  return {
    ...listing,
    authorizeAdd,
    listAllCategories,

    add: async (ctx, { employeeId, category, fileName, name, bytes }) => {
      await authorizeAdd(ctx, employeeId, category);
      // Reading a body takes time, so the right is checked again before the transaction opens; the
      // file's type and contents are checked before it too.
      const uploaded = checkedDocument(fileName, bytes, logger);
      const documentName = documentNameOf(name ?? uploaded.name);
      const { name: categoryName } = await categoryFor(orm, category, employeeId, logger);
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
        await appendDocumentChange(ctx, tx, row, documentAdded(addedDocument, categoryName));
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

    listFor: async (ctx, employeeId) =>
      listDocumentSections(ctx, access, await employeeCategories(orm), employeeId, (categories) =>
        documentRepository(orm).findByEmployee(employeeId, categories),
      ),

    listCompanyDocuments: async (ctx) =>
      listDocumentSections(
        ctx,
        access,
        await companyCategories(orm),
        COMPANY_DOCUMENT_SUBJECT,
        () => documentRepository(orm).findCompanyDocuments(),
      ),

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
        await appendDocumentChange(ctx, tx, row, documentRenamed(row, newName));
        return documentOf(updated);
      });
      logger.info(
        { documentId: renamed.id, employeeId: renamed.employeeId, category: renamed.category },
        "Document renamed",
      );
      return renamed;
    },

    move: async (ctx, { id, category }) => {
      const row = await access.readable(ctx, id);
      const oldCategoryName = await categoryName(orm, row.category);
      const { name: newCategoryName } = await categoryFor(orm, category, row.employeeId, logger);
      await access.requireChange(ctx, "update", row, category);
      const changes = documentMoved(row, oldCategoryName, newCategoryName);
      const updatedAt = clock();
      const moved = await transact(async (tx) => {
        const updated = await withoutVanishedCategory(logger, () =>
          documentRepository(tx).update(row.id, { category, updatedAt }),
        );
        if (!updated) {
          throw refuseDocument(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, { documentId: row.id });
        }
        await appendDocumentChange(ctx, tx, row, changes);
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
        await appendDocumentChange(ctx, tx, row, documentDeleted(row, categoryNameOfRow));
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
        {
          documentId: row.id,
          employeeId: row.employeeId,
          category: row.category,
          inline: opensInline(row.mimeType),
        },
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
    return await withoutVanishedCategory(logger, () => documentRepository(tx).insert(newDocument));
  } catch (error) {
    if (!isForeignKeyViolation(error, DOCUMENTS_EMPLOYEE_FOREIGN_KEY)) throw error;
    throw refuseDocument(logger, "NOT_FOUND", EMPLOYEE_NOT_FOUND, {
      employeeId: newDocument.employeeId,
    });
  }
}

/**
 * Runs the write; a category deleted between the checks and the write answers the refusal the check
 * would.
 */
async function withoutVanishedCategory<T>(logger: Logger, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (!isForeignKeyViolation(error, DOCUMENTS_CATEGORY_FOREIGN_KEY)) throw error;
    throw unknownCategory(logger);
  }
}

/** Appends the change to its history: a company document's lines sit on its own record. */
async function appendDocumentChange(
  ctx: SecurityContext,
  tx: Tx,
  document: Pick<Document, "id" | "employeeId">,
  changes: FieldChange[],
): Promise<void> {
  const line = { operation: "UPDATED" as const, cause: { kind: "EDITED_DIRECTLY" as const } };
  await history.append(
    ctx,
    tx,
    document.employeeId !== null
      ? { ...line, recordType: "employee", records: [{ recordId: document.employeeId, changes }] }
      : { ...line, recordType: "document", records: [{ recordId: document.id, changes }] },
  );
}

/** The category with this key and the kind its subject needs, or INVALID_INPUT on the `category` field. */
async function categoryFor(orm: Orm, key: string, employeeId: string | null, logger: Logger) {
  const category = await documentRepository(orm).findCategory(key);
  const kind = employeeId === null ? "COMPANY_DOCUMENTS" : "EMPLOYEE_DOCUMENTS";
  if (!category || category.kind !== kind) {
    // Only a stored key is logged; any other text is the caller's, not a category (RULE31).
    throw unknownCategory(logger, { ...(category && { category: category.key }), employeeId });
  }
  return category;
}

/** The refusal of a category that no longer exists, logged with its field (RULE31). */
function unknownCategory(
  logger: Logger,
  ids: { category?: string; employeeId?: string | null } = {},
): ApplicationError {
  logDocumentRefusal(logger, "INVALID_INPUT", { field: "category", ...ids });
  return invalidInput([{ field: "category", code: "unknown_category" }]);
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
