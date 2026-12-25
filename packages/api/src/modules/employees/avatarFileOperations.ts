import { z } from "zod";

import { fileDownload, type FileOperation, fileUpload, imageDownloadOf } from "../../core/files";
import { type EmployeeAvatarService, type EmployeeReadService, MAX_AVATAR_BYTES } from "./app";
import { avatarUrl } from "./http";

/** Setting and downloading an employee's avatar, as an agent runs it. */
export function avatarFileOperations(
  employees: EmployeeReadService & EmployeeAvatarService,
): FileOperation[] {
  return [
    fileUpload({
      name: "employees.setAvatar",
      kind: "write",
      description: "Replaces an employee's avatar, their profile photo or picture, with an image.",
      values: z.strictObject({ employeeId: z.uuid() }),
      returns: "avatarUrl",
      maxBytes: MAX_AVATAR_BYTES,
      run: async (ctx, { employeeId }, { bytes }) => {
        const { employee } = await employees.saveAvatar(ctx, { id: employeeId, bytes });
        return { avatarUrl: employee?.avatarFileId ? avatarUrl(employee.avatarFileId) : null };
      },
    }),
    fileDownload({
      name: "employees.downloadAvatar",
      description:
        "Downloads an employee's avatar, their profile photo or picture. fileId is the last part of its avatarUrl.",
      values: z.strictObject({ fileId: z.uuid() }),
      run: async (ctx, { fileId }) =>
        imageDownloadOf("avatar", await employees.readAvatar(ctx, fileId)),
    }),
  ];
}
