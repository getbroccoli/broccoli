import { TAB_ID } from "@/apollo";
import type { MessageKey } from "@/i18n";

/** The API's limit; larger files are refused here without a request. */
const MAX_AVATAR_BYTES = 15 * 1024 * 1024;

/** An uploaded photo's URL, or why the upload was refused. */
export type AvatarUpload = { avatarUrl: string | null } | { failure: MessageKey };

/** Replaces an employee's photo with `file`. */
export async function uploadAvatar(employeeId: string, file: File): Promise<AvatarUpload> {
  if (file.size > MAX_AVATAR_BYTES) return { failure: "people.photo.invalid" };
  try {
    const response = await fetch(`/api/employees/${employeeId}/avatar`, {
      method: "PUT",
      // The live stream skips the tab that made the change.
      headers: { "x-broccoli-tab": TAB_ID },
      body: file,
    });
    if (response.ok) {
      return (await response.json()) as { avatarUrl: string | null };
    }
    const refusedImage = response.status === 400 || response.status === 413;
    return { failure: refusedImage ? "people.photo.invalid" : "people.photo.saveFailed" };
  } catch {
    return { failure: "people.photo.saveFailed" };
  }
}
