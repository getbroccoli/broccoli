import { randomBytes } from "node:crypto";
import type { SecretBox } from "@getbroccoli/sdk/module";

/** What live keeps encrypted for a sandbox: its role's password and its key. */
export interface SandboxSecrets {
  databasePassword: string;
  sandboxKey: string;
}

export function readSandboxSecrets(secretBox: SecretBox, sealed: string): SandboxSecrets {
  return JSON.parse(secretBox.decrypt(sealed)) as SandboxSecrets;
}

export function sealSandboxSecrets(secretBox: SecretBox, secrets: SandboxSecrets): string {
  return secretBox.encrypt(JSON.stringify(secrets));
}

/** 32 random bytes as base64url, for a password, key or credential. */
export function randomSecret(): string {
  return randomBytes(32).toString("base64url");
}
