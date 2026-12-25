import { isForeignKeyViolation, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { Employee } from "@getbroccoli/sdk/employees";

import { createFileStorageService } from "../../../core/files";
import type { RasterImage } from "../../../utils";
import { employeeRepository } from "./employeeRepository";

const fileStorage = createFileStorageService();

/** Employees' avatars, stored in Postgres inside a transaction. */
export interface EmployeeAvatarRepository {
  /**
   * Stores an employee's new avatar, or none, and deletes the previous one's file unless another
   * row still uses it, such as a person or an unfinished import sharing the photo. Returns the
   * employee before and after; null when no employee has the id.
   */
  replace(
    employeeId: string,
    avatar: RasterImage | null,
  ): Promise<{ before: Employee; after: Employee } | null>;
}

export function employeeAvatarRepository(tx: Tx): EmployeeAvatarRepository {
  return {
    replace: async (employeeId, avatar) => {
      const avatarFileId =
        avatar &&
        (await fileStorage.storeFile(tx, { content: avatar.bytes, mimeType: avatar.mimeType }));
      const saved = await employeeRepository(tx).update(employeeId, { avatarFileId });
      if (saved?.before.avatarFileId) {
        await deleteUnusedFile(tx, saved.before.avatarFileId);
      }
      return saved;
    },
  };
}

/** Deletes a file no row uses any more, leaving one that is still referenced. */
async function deleteUnusedFile(tx: Tx, fileId: string): Promise<void> {
  try {
    // A savepoint, so the refused delete leaves the caller's transaction usable.
    await ormOf(tx).transaction((savepoint) => fileStorage.deleteFiles(savepoint, [fileId]));
  } catch (error) {
    if (!isForeignKeyViolation(error)) throw error;
  }
}
