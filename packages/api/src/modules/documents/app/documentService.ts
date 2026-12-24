import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import { opensInline } from "../../../core/files";
import type { FileStorageService, StoredFile } from "../../../core/files";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  COMPANY_DOCUMENT_SUBJECT,
  documentNameOf,
  downloadNameOf,
  type Document,
  type DocumentCategory,
  type EmployeeDocumentVisibility,
  isEmployeeDocumentVisibility,
} from "../domain";
import {
  documentFolderRepository,
  documentCategoryRepository,
  documentRepository,
  type DocumentRow,
  type StoredDocumentCategory,
} from "../db";
import {
  appendDocumentChange,
  categoryName,
  documentAdded,
  documentDeleted,
  documentMoved,
  documentRenamed,
  folderLabel,
} from "./documentHistory";
import { createDocumentAccess } from "./documentAccess";
import {
  companyCategories,
  createDocumentListing,
  employeeCategories,
  listDocumentSections,
  type DocumentListing,
  type DocumentSections,
} from "./documentList";
import { categoryFor } from "./documentCategoryOf";
import { requireDocumentFolder } from "./documentFolderService";
import { documentCategoriesOf, documentOf } from "./documentOf";
import {
  insertDocument,
  refuseVisibilityOfCompanyDocument,
  requireEmployee,
  withoutVanishedPlace,
} from "./documentWrites";
import { DOCUMENT_RECORD_TYPE, documentProperty } from "./documentRecordType";
import {
  checkedDocument,
  DOCUMENT_NOT_FOUND,
  logDocumentRefusal,
  refuseDocument,
} from "./documentRefusal";

/** An employee's documents by category, and whether the caller may add one. */
export type EmployeeDocuments = DocumentSections;

/** The company's documents by category, and whether the caller may add one. */
export type CompanyDocuments = DocumentSections;

/** Where a new document goes, and who sees it when the caller chose that. */
export type DocumentPlaceInput = Pick<
  AddDocumentInput,
  "employeeId" | "category" | "folderId" | "visibility"
>;

export interface AddDocumentInput {
  /** Null for a company document. */
  employeeId: string | null;
  category: string;
  fileName: string;
  /** Defaults to the file's own name. */
  name?: string;
  /** A folder of the category for the same person; null or absent puts it at the top level. */
  folderId?: string | null;
  /** Who sees this file; absent, it starts with what its category says. Only for an employee's. */
  visibility?: EmployeeDocumentVisibility;
  bytes: Buffer;
}

export interface RenameDocumentInput {
  id: string;
  name: string;
}

export interface MoveDocumentInput {
  id: string;
  category: string;
  /** A folder of that category for the same person; null or absent is its top level. */
  folderId?: string | null;
}

/** Reading and changing an employee's or the company's documents, each checked against its category. */
export interface DocumentService extends DocumentListing {
  /**
   * The checks an add must pass before its body is read: the create grant there, the employee's
   * existence when it is about one, and a category of the right kind. FORBIDDEN, NOT_FOUND or
   * INVALID_INPUT. Choosing who sees the file takes the right to change every one in the category.
   */
  authorizeAdd(ctx: SecurityContext, place: DocumentPlaceInput): Promise<void>;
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
  /** The records handle: a document's labels go with it. */
  records: Pick<Records, "trusted">;
  clock?: () => Date;
}

export function createDocumentService(dependencies: DocumentServiceDependencies): DocumentService {
  const { orm, transact, logger, employees, files, records } = dependencies;
  const { clock = () => new Date() } = dependencies;
  const access = createDocumentAccess({ orm, logger });
  const listing = createDocumentListing({ orm, logger });
  const property = documentProperty(orm);
  const sections = (
    ctx: SecurityContext,
    categories: DocumentCategory[],
    subject: string,
    employeeId: string | null,
    find: (keys: string[]) => Promise<DocumentRow[]>,
  ) =>
    listDocumentSections(ctx, property, categories, subject, find, (keys) =>
      documentFolderRepository(orm).findBySubject(employeeId, keys),
    );

  async function authorizeAdd(
    ctx: SecurityContext,
    { employeeId, category, folderId, visibility }: DocumentPlaceInput,
  ): Promise<void> {
    await access.requireCreate(ctx, employeeId, category);
    await requireEmployee(ctx, employees, employeeId, logger);
    await categoryFor(orm, category, employeeId, logger);
    if (folderId)
      await requireDocumentFolder(ctx, access, folderId, { category, employeeId }, logger);
    if (!visibility) return;
    if (employeeId === null) throw refuseVisibilityOfCompanyDocument(logger, { category });
    await access.requireVisibilityChoice(ctx, category, { employeeId, category });
  }

  const listAllCategories = async () =>
    documentCategoriesOf(await documentCategoryRepository(orm).findCategories());

  return {
    ...listing,
    authorizeAdd,
    listAllCategories,

    add: async (ctx, { fileName, name, bytes, ...place }) => {
      const { employeeId, category, folderId = null } = place;
      await authorizeAdd(ctx, place);
      // Reading a body takes time, so the right is checked again before the transaction opens; the
      // file's type and contents are checked before it too.
      const uploaded = checkedDocument(fileName, bytes, logger);
      const documentName = documentNameOf(name ?? uploaded.name);
      const stored = await categoryFor(orm, category, employeeId, logger);
      await access.requireCreate(ctx, employeeId, category);
      const now = clock();
      const added = await transact(async (tx) => {
        const fileId = await files.storeFile(tx, { content: bytes, mimeType: uploaded.mimeType });
        const row = await insertDocument(
          tx,
          {
            employeeId,
            category,
            visibility: place.visibility ?? startingVisibility(stored),
            folderId,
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
        await appendDocumentChange(ctx, tx, row, documentAdded(addedDocument, stored.name));
        return addedDocument;
      });
      logger.info(
        {
          documentId: added.id,
          employeeId,
          category,
          folderId,
          sizeBytes: added.sizeBytes,
          mimeType: added.mimeType,
        },
        "Document added",
      );
      return added;
    },

    listFor: async (ctx, employeeId) =>
      sections(ctx, await employeeCategories(orm), employeeId, employeeId, (categories) =>
        documentRepository(orm).findByEmployee(employeeId, categories),
      ),

    listCompanyDocuments: async (ctx) =>
      sections(ctx, await companyCategories(orm), COMPANY_DOCUMENT_SUBJECT, null, () =>
        documentRepository(orm).findCompanyDocuments(),
      ),

    rename: async (ctx, { id, name }) => {
      const row = await access.readable(ctx, id);
      await access.requireChange(ctx, "update", row);
      const newName = documentNameOf(name);
      const updatedAt = clock();
      const renamed = await transact(async (tx) => {
        const updated = await documentRepository(tx).update(row.id, { name: newName, updatedAt });
        if (!updated)
          throw refuseDocument(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, { documentId: row.id });
        if (newName !== row.name)
          await appendDocumentChange(ctx, tx, row, documentRenamed(row, newName));
        return documentOf(updated);
      });
      logger.info(
        { documentId: renamed.id, employeeId: renamed.employeeId, category: renamed.category },
        "Document renamed",
      );
      return renamed;
    },

    move: async (ctx, { id, category, folderId = null }) => {
      const row = await access.readable(ctx, id);
      const oldCategoryName = await categoryName(orm, row.category);
      const newCategory = await categoryFor(orm, category, row.employeeId, logger);
      await access.requireChange(ctx, "update", row, category);
      const place = { category, employeeId: row.employeeId };
      const folder = folderId
        ? await requireDocumentFolder(ctx, access, folderId, place, logger)
        : null;
      const sameCategory = category === row.category;
      // A place is its folder's path, or its category's at the top level; the old folder's path
      // stays out after a category change, as the document's new readers may not see it, and a
      // move to another category's top level is the category change alone.
      const oldFolder = sameCategory ? await folderLabel(orm, row.folderId, newCategory) : null;
      const folderChanged = sameCategory ? (folder?.id ?? null) !== row.folderId : folder !== null;
      const changes = documentMoved(
        row,
        sameCategory ? null : { from: oldCategoryName, to: newCategory.name },
        folderChanged
          ? {
              from: oldFolder ?? oldCategoryName,
              to: (await folderLabel(orm, folder?.id ?? null, newCategory)) ?? newCategory.name,
            }
          : null,
      );
      const updatedAt = clock();
      const moved = await transact(async (tx) => {
        const updated = await withoutVanishedPlace(logger, () =>
          documentRepository(tx).update(row.id, {
            category,
            folderId: folder?.id ?? null,
            updatedAt,
          }),
        );
        if (!updated)
          throw refuseDocument(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, { documentId: row.id });
        if (changes.length > 0) await appendDocumentChange(ctx, tx, row, changes);
        return documentOf(updated);
      });
      logger.info(
        {
          documentId: moved.id,
          employeeId: moved.employeeId,
          fromCategory: row.category,
          toCategory: category,
          fromFolderId: row.folderId,
          toFolderId: moved.folderId,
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
        if (!deleted)
          throw refuseDocument(logger, "NOT_FOUND", DOCUMENT_NOT_FOUND, { documentId: row.id });
        await files.deleteFiles(tx, [deleted.fileId]);
        await records.trusted(tx).deleteLabels(DOCUMENT_RECORD_TYPE, [row.id]);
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

/** What the category's new employee files start with; none for a company one, which follows it. */
function startingVisibility({ kind, visibility }: StoredDocumentCategory) {
  return kind === "EMPLOYEE_DOCUMENTS" && isEmployeeDocumentVisibility(visibility)
    ? visibility
    : null;
}

/** Who added the document: the signed-in user's employee, also when they act as someone else. */
function addedBy(ctx: SecurityContext): string | null {
  return ctx.actor?.employeeId ?? ctx.user?.employeeId ?? null;
}
