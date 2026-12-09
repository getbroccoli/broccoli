import type { Orm } from "@getbroccoli/sdk/db";
import type { SecretBox } from "@getbroccoli/sdk/module";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { readSecret, saveSecret } from "../../secrets";
import { instanceRepository } from "../db";

/** The persistent Broccoli AI trial token of this install. */
export interface BroccoliAiTokensService {
  /** Reads the token, moving an older database token into the data folder on first use. */
  read: (ctx: SecurityContext) => Promise<string | null>;
  save: (ctx: SecurityContext, token: string) => Promise<void>;
}

export function createBroccoliAiTokensService({
  orm,
  secretBox,
  dataDir,
}: {
  orm: Orm;
  secretBox: SecretBox;
  dataDir: string;
}): BroccoliAiTokensService {
  return {
    read: (ctx) => {
      ctx.require("MANAGE_WORKSPACE");
      return readToken(orm, secretBox, dataDir);
    },
    save: (ctx, token) => {
      ctx.require("MANAGE_WORKSPACE");
      return saveSecret(dataDir, TOKEN_SECRET, secretBox.encrypt(token));
    },
  };
}

// Encrypted, in the data folder, so the trial token survives replacing the database.
const TOKEN_SECRET = "broccoli-ai-token";

async function readToken(orm: Orm, secretBox: SecretBox, dataDir: string): Promise<string | null> {
  const saved = await readSecret(dataDir, TOKEN_SECRET);
  if (saved !== null) {
    return secretBox.decrypt(saved);
  }
  const repository = instanceRepository(orm);
  const encrypted = await repository.readBroccoliAiToken();
  if (encrypted === null) {
    return null;
  }
  const token = secretBox.decrypt(encrypted);
  await saveSecret(dataDir, TOKEN_SECRET, encrypted);
  await repository.saveBroccoliAiToken(null);
  return token;
}
