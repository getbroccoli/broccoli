import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { SecretBox } from "@getbroccoli/sdk/module";
import { instanceRepository } from "../db";

/** The managed instance's own credential, or null before its init. */
export function readInstanceCredential(db: Orm | Tx, secretBox: SecretBox): Promise<string | null> {
  return instanceRepository(db)
    .readInstanceCredential()
    .then((encrypted) => (encrypted === null ? null : secretBox.decrypt(encrypted)));
}
