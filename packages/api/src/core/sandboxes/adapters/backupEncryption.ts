import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, rm, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

const IV_BYTES = 12;
const TAG_BYTES = 16;

/** The key for release backups, derived so the instance's secret is never used for two purposes. */
export function backupKeyFrom(secret: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "", "broccoli release backups v1", 32));
}

/** Writes `iv | ciphertext | tag`; the name is authenticated, so an object cannot pass as another. */
export async function encryptBackupFile(key: Buffer, name: string, source: string, target: string) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(name));
  await pipeline(
    (async function* () {
      yield iv;
      for await (const chunk of createReadStream(source)) yield cipher.update(chunk as Buffer);
      yield cipher.final();
      yield cipher.getAuthTag();
    })(),
    createWriteStream(target, { flags: "wx", mode: 0o600 }),
  );
}

/** Refuses, and leaves no file, unless every byte and the name are those that were sealed. */
export async function decryptBackupFile(key: Buffer, name: string, source: string, target: string) {
  const { size } = await stat(source);
  if (size < IV_BYTES + TAG_BYTES) throw new Error("Sealed backup is too short");
  const head = await open(source, "r");
  const iv = Buffer.alloc(IV_BYTES);
  const tag = Buffer.alloc(TAG_BYTES);
  try {
    await head.read(iv, 0, IV_BYTES, 0);
    await head.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
  } finally {
    await head.close();
  }
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(name));
  decipher.setAuthTag(tag);
  try {
    await pipeline(
      (async function* () {
        const body = createReadStream(source, { start: IV_BYTES, end: size - TAG_BYTES - 1 });
        for await (const chunk of body) yield decipher.update(chunk as Buffer);
        yield decipher.final();
      })(),
      createWriteStream(target, { flags: "wx", mode: 0o600 }),
    );
  } catch (error) {
    await rm(target, { force: true });
    throw error;
  }
}
