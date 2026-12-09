import type { Orm } from "@broccoli/sdk/db";
import type { SecretBox } from "@broccoli/sdk/module";
import { instanceRepository } from "../db";

/** The managed instance's own credential, or null before its init. */
export function readInstanceCredential(orm: Orm, secretBox: SecretBox): Promise<string | null> {
  return instanceRepository(orm)
    .readInstanceCredential()
    .then((encrypted) => (encrypted === null ? null : secretBox.decrypt(encrypted)));
}
