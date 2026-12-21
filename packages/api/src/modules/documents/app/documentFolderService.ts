import { ApplicationError, invalidInput, type Logger } from "@getbroccoli/sdk";
import { isForeignKeyViolation, type Orm, type Transact } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import {
  DOCUMENT_FOLDERS_CATEGORY_FOREIGN_KEY,
  DOCUMENT_FOLDERS_EMPLOYEE_FOREIGN_KEY,
  DOCUMENT_FOLDERS_PARENT_FOREIGN_KEY,
  DOCUMENTS_FOLDER_FOREIGN_KEY,
  documentFolderRepository,
  type DocumentFolderRow,
} from "../db";
import { DocumentFolderNameTakenError, parseFolderName, type DocumentFolder } from "../domain";
import { createDocumentAccess, type DocumentAccess, type FolderAccess } from "./documentAccess";
import { categoryFor, unknownCategory } from "./documentCategoryOf";
import { FOLDER_NOT_FOUND, logDocumentRefusal, refuseDocument } from "./documentRefusal";
import { employeeNotFound, requireEmployee } from "./documentWrites";

export interface CreateDocumentFolderInput {
  /** Null for a company folder. */
  employeeId: string | null;
  category: string;
  /** Null at the category's top level. */
  parentId: string | null;
  name: string;
}

/** Making, renaming, moving and deleting folders, each checked against its category. */
export interface DocumentFolderService {
  create(ctx: SecurityContext, input: CreateDocumentFolderInput): Promise<DocumentFolder>;
  rename(ctx: SecurityContext, input: { id: string; name: string }): Promise<DocumentFolder>;
  /** Moves the folder under another folder of its category and person, or to the top level. */
  move(
    ctx: SecurityContext,
    input: { id: string; parentId: string | null },
  ): Promise<DocumentFolder>;
  /** Deletes an empty folder; returns its id. */
  delete(ctx: SecurityContext, id: string): Promise<string>;
  /** What the caller may do to each folder; reads their grants once for many folders. */
  accessOf(ctx: SecurityContext): Promise<(folder: DocumentFolder) => FolderAccess>;
}

export interface DocumentFolderServiceDependencies {
  orm: Orm;
  /** The employees handle: a folder is made for an employee the caller may read. */
  employees: Employees;
  transact: Transact;
  logger: Logger;
  clock?: () => Date;
}

const NOT_EMPTY = "Move or delete what is in this folder first.";

export function createDocumentFolderService({
  orm,
  employees,
  transact,
  logger,
  clock = () => new Date(),
}: DocumentFolderServiceDependencies): DocumentFolderService {
  const access = createDocumentAccess({ orm, logger });
  const folders = documentFolderRepository(orm);

  return {
    create: async (ctx, { employeeId, category, parentId, name }) => {
      await access.requireCreate(ctx, employeeId, category);
      await requireEmployee(ctx, employees, employeeId, logger);
      await categoryFor(orm, category, employeeId, logger);
      const folderName = parseFolderName(name);
      if (parentId !== null) {
        await requireFolderOf(ctx, access, parentId, { category, employeeId }, logger);
      }
      const now = clock();
      const created = await refuseClash(logger, () =>
        withoutVanishedPlace(logger, employeeId, () =>
          transact((tx) =>
            documentFolderRepository(tx).insert({
              category,
              employeeId,
              parentId,
              name: folderName,
              createdAt: now,
              updatedAt: now,
            }),
          ),
        ),
      );
      logger.info(
        { folderId: created.id, employeeId, category, parentId },
        "Document folder created",
      );
      return created;
    },

    rename: async (ctx, { id, name }) => {
      const folder = await access.readableFolder(ctx, id);
      await access.requireFolderChange(ctx, "update", folder);
      const folderName = parseFolderName(name);
      const renamed = await refuseClash(logger, () =>
        folders.update(folder.id, { name: folderName, updatedAt: clock() }),
      );
      if (!renamed) throw gone(logger, folder.id);
      logChange(logger, renamed, "Document folder renamed");
      return renamed;
    },

    move: async (ctx, { id, parentId }) => {
      const folder = await access.readableFolder(ctx, id);
      await access.requireFolderChange(ctx, "update", folder);
      if (parentId !== null) {
        const parent = await requireFolderOf(ctx, access, parentId, folder, logger);
        if ((await folders.findTreeIds(folder.id)).includes(parent.id)) {
          throw invalidFolder(logger, "parentId", { folderId: folder.id });
        }
      }
      const moved = await refuseClash(logger, () =>
        folders.update(folder.id, { parentId, updatedAt: clock() }),
      );
      if (!moved) throw gone(logger, folder.id);
      logChange(logger, moved, "Document folder moved");
      return moved;
    },

    delete: async (ctx, id) => {
      const folder = await access.readableFolder(ctx, id);
      await access.requireFolderChange(ctx, "delete", folder);
      await transact(async (tx) => {
        const inside = documentFolderRepository(tx);
        if (await inside.holdsAnything(folder.id)) throw notEmpty(logger, folder.id);
        try {
          await inside.delete(folder.id);
        } catch (error) {
          // Something landed in it between the check and the delete.
          const reached = [DOCUMENTS_FOLDER_FOREIGN_KEY, DOCUMENT_FOLDERS_PARENT_FOREIGN_KEY];
          if (!reached.some((key) => isForeignKeyViolation(error, key))) throw error;
          throw notEmpty(logger, folder.id);
        }
      });
      logChange(logger, folder, "Document folder deleted");
      return folder.id;
    },

    accessOf: (ctx) => access.folderAccess(ctx),
  };
}

/**
 * The folder with this id, readable by the caller, of the given category and person; INVALID_INPUT
 * on the `parentId` field otherwise.
 */
async function requireFolderOf(
  ctx: SecurityContext,
  access: DocumentAccess,
  id: string,
  place: { category: string; employeeId: string | null },
  logger: Logger,
  field = "parentId",
): Promise<DocumentFolderRow> {
  const folder = await access.findReadableFolder(ctx, id);
  if (!folder || folder.category !== place.category || folder.employeeId !== place.employeeId) {
    throw invalidFolder(logger, field, { folderId: folder?.id });
  }
  return folder;
}

/** The documents service's check of a document's folder: the same rule on the `folderId` field. */
export function requireDocumentFolder(
  ctx: SecurityContext,
  access: DocumentAccess,
  id: string,
  place: { category: string; employeeId: string | null },
  logger: Logger,
): Promise<DocumentFolderRow> {
  return requireFolderOf(ctx, access, id, place, logger, "folderId");
}

function invalidFolder(
  logger: Logger,
  field: string,
  ids: { folderId?: string },
): ApplicationError {
  logDocumentRefusal(logger, "INVALID_INPUT", { field, ...ids });
  return invalidInput([{ field, code: "invalid_folder" }]);
}

function gone(logger: Logger, folderId: string): ApplicationError {
  return refuseDocument(logger, "NOT_FOUND", FOLDER_NOT_FOUND, { folderId });
}

function notEmpty(logger: Logger, folderId: string): ApplicationError {
  return refuseDocument(logger, "CONFLICT", NOT_EMPTY, { folderId });
}

/** Runs the write; a taken name or a parent deleted since its check answers the refusal. */
async function refuseClash<T>(logger: Logger, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isForeignKeyViolation(error, DOCUMENT_FOLDERS_PARENT_FOREIGN_KEY)) {
      throw invalidFolder(logger, "parentId", {});
    }
    if (!(error instanceof DocumentFolderNameTakenError)) throw error;
    logDocumentRefusal(logger, "INVALID_INPUT", { field: "name" });
    throw invalidInput([{ field: "name", code: "taken" }]);
  }
}

/** A category or employee deleted between the checks and the insert answers as missing. */
async function withoutVanishedPlace<T>(
  logger: Logger,
  employeeId: string | null,
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isForeignKeyViolation(error, DOCUMENT_FOLDERS_CATEGORY_FOREIGN_KEY)) {
      throw unknownCategory(logger);
    }
    if (isForeignKeyViolation(error, DOCUMENT_FOLDERS_EMPLOYEE_FOREIGN_KEY)) {
      throw employeeNotFound(logger, employeeId);
    }
    throw error;
  }
}

function logChange(logger: Logger, folder: DocumentFolderRow, message: string): void {
  logger.info(
    {
      folderId: folder.id,
      employeeId: folder.employeeId,
      category: folder.category,
      parentId: folder.parentId,
    },
    message,
  );
}
