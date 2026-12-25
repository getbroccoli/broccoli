import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import { type Employee, employeeNotFound } from "@getbroccoli/sdk/employees";
import type { ModuleDependencies } from "@getbroccoli/sdk/module";
import type { HistoryLine } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createRecordHistoryService } from "../../../core/records";
import { normalizeImage, type RasterImage } from "../../../utils";
import { employeeAvatarRepository, employmentRepository } from "../db";
import { employeeDirectory } from "./employeeDirectory";
import { readableResult } from "./readableResult";

const recordHistory = createRecordHistoryService();

/** The largest image Broccoli accepts as an employee's avatar; phone cameras go over 5 MB. */
export const MAX_AVATAR_BYTES = 15 * 1024 * 1024;

/** Changes employees' avatars. Whoever may update an employee's `avatar` field may, like employees their own. */
export interface EmployeeAvatarService {
  /**
   * Replaces an employee's avatar with an uploaded image and records that it changed. Refuses
   * bytes that are no usable image, and an unknown id with NOT_FOUND. The employee and line are
   * null when the caller may not read the employee.
   */
  saveAvatar: (
    ctx: SecurityContext,
    input: { id: string; bytes: Buffer },
  ) => Promise<{ employee: Employee | null; historyLine: HistoryLine | null }>;
  /** Removes an employee's avatar, recording nothing without one. Returns like `saveAvatar`. */
  removeAvatar: (
    ctx: SecurityContext,
    input: { id: string },
  ) => Promise<{ employee: Employee | null; historyLine: HistoryLine | null }>;
}

export function createEmployeeAvatarService({
  transact,
  logger,
}: Pick<ModuleDependencies, "transact" | "logger">): EmployeeAvatarService {
  const replaceAvatar = async (
    ctx: SecurityContext,
    employeeId: string,
    avatar: RasterImage | null,
  ) => {
    const { employee, historyLine } = await transact((tx) =>
      replaceWithHistory(ctx, tx, employeeId, avatar),
    );
    if (historyLine) {
      logger.info(
        { employeeId, historyId: historyLine.id, removed: avatar === null },
        "Changed an employee's avatar",
      );
    }
    return readableResult(ctx, employee, historyLine);
  };

  return {
    async saveAvatar(ctx, { id, bytes }) {
      const employeeId = await requireAvatarWrite(ctx, id);
      const avatar = await normalizeImage(bytes, { maxBytes: MAX_AVATAR_BYTES });
      if (!avatar) {
        throw invalidInput([{ field: "avatar", code: "invalid" }]);
      }
      return replaceAvatar(ctx, employeeId, avatar);
    },
    async removeAvatar(ctx, { id }) {
      return replaceAvatar(ctx, await requireAvatarWrite(ctx, id), null);
    },
  };
}

/** The employee's id, once the caller may change their avatar; an id that is no uuid is NOT_FOUND to whoever may change everyone's. */
async function requireAvatarWrite(ctx: SecurityContext, id: string): Promise<string> {
  const employeeId = parseUuid(id);
  if (!employeeId) {
    ctx.requireEveryRecord("employee", "update");
    throw employeeNotFound();
  }
  await ctx.requireWrite("employee", [employeeId], ["avatar"]);
  return employeeId;
}

/** Replaces the avatar with a line that names no file, as the replaced one is gone; refuses an employee deleted meanwhile. */
async function replaceWithHistory(
  ctx: SecurityContext,
  tx: Tx,
  employeeId: string,
  avatar: RasterImage | null,
): Promise<{ employee: Employee; historyLine: HistoryLine | null }> {
  await employmentRepository(tx).lockForWrites();
  // The reporting line may have changed while the update waited for the lock.
  const directory = employeeDirectory(tx);
  await ctx.requireWrite("employee", [employeeId], ["avatar"], { directory });
  const saved = await employeeAvatarRepository(tx).replace(employeeId, avatar);
  if (!saved) {
    throw employeeNotFound();
  }
  if (saved.before.avatarFileId === saved.after.avatarFileId) {
    return { employee: saved.after, historyLine: null };
  }
  const [line] = await recordHistory.append(ctx, tx, {
    recordType: "employee",
    operation: "UPDATED",
    cause: { kind: "EDITED_DIRECTLY" },
    records: [
      { recordId: employeeId, changes: [{ field: "avatar", oldValue: null, newValue: null }] },
    ],
  });
  return { employee: saved.after, historyLine: line! };
}
