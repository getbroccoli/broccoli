import type { Orm } from "@getbroccoli/sdk/db";

import { files } from "../../src/core/files";

/** The id of a stored file holding `content` as `mimeType`, skipping the use cases. */
export async function seedFile(
  orm: Orm,
  { content, mimeType }: { content: Buffer; mimeType: string },
): Promise<string> {
  const [file] = await orm.insert(files).values({ content, mimeType }).returning({ id: files.id });
  return file!.id;
}
