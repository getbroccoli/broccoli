import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { expect, inject, it, onTestFinished } from "vitest";

import { createEmptyTestDatabase, createLogger } from "#test/support";

import { CORE_JOURNAL_TABLE, connectDatabase } from ".";

const run = inject("testRun");
const CONTENT = Buffer.from("%PDF-1.7\n");
const CONTENT_SHA256 = "0716f9264c9fe19f5d7455276107f3ddcc1d3497f63d60689a73558ae8a1bf5e";
const FILE_ID = "018dd238-f8b2-7000-8000-000000000101";
const OTHER_FILE_ID = "018dd238-f8b2-7000-8000-000000000102";
const ATTACHMENT_ID = "018dd238-f8b2-7000-8000-000000000201";

it("backfills attachment hashes and adds receipt reading consent", async () => {
  const preMigrationFolder = preReceiptReadingMigrations();
  const database = await emptyDatabase();
  await migrate(database.orm, {
    migrationsFolder: preMigrationFolder,
    migrationsTable: CORE_JOURNAL_TABLE,
  });
  await seedAttachment(database.orm);
  const columns = await consentColumns(database.orm);
  expect(columns).toEqual([]);

  await database.migrate([]);

  const { rows: attachments } = await database.orm.execute<{ sha256: string }>(
    sql`select sha256 from record_attachments where id = ${ATTACHMENT_ID}`,
  );
  expect(attachments).toEqual([{ sha256: CONTENT_SHA256 }]);
  const { rows: consent } = await database.orm.execute<{
    ai_receipt_reading_allowed_at: Date | null;
  }>(sql`select ai_receipt_reading_allowed_at from instance`);
  expect(consent).toEqual([{ ai_receipt_reading_allowed_at: null }]);
  await expect(insertAttachmentWithoutHash(database.orm)).rejects.toMatchObject({
    cause: { code: "23502" },
  });
  const { rows: indexes } = await database.orm.execute<{ indexname: string }>(sql`
    select indexname from pg_indexes
    where schemaname = 'public'
      and tablename = 'record_attachments'
      and indexname = 'record_attachments_sha256_idx'
  `);
  expect(indexes).toEqual([{ indexname: "record_attachments_sha256_idx" }]);
});

function preReceiptReadingMigrations(): string {
  const sourceFolder = fileURLToPath(new URL("../../../drizzle/", import.meta.url));
  const folder = mkdtempSync(join(tmpdir(), "broccoli-pre-receipt-reading-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const journal = JSON.parse(readFileSync(join(sourceFolder, "meta/_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  } & Record<string, unknown>;
  const receiptReadingIndex = journal.entries.findIndex(({ tag }) => tag.startsWith("0068_"));
  const entries = journal.entries.slice(
    0,
    receiptReadingIndex === -1 ? undefined : receiptReadingIndex,
  );
  mkdirSync(join(folder, "meta"), { recursive: true });
  writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
  for (const { tag } of entries) {
    copyFileSync(join(sourceFolder, `${tag}.sql`), join(folder, `${tag}.sql`));
  }
  return folder;
}

async function seedAttachment(orm: Awaited<ReturnType<typeof connectDatabase>>["orm"]) {
  await orm.execute(sql`
    insert into files (id, content, mime_type)
    values (${FILE_ID}, decode(${CONTENT.toString("hex")}, 'hex'), 'application/pdf')
  `);
  await orm.execute(sql`
    insert into record_attachments (
      id, record_type, record_id, file_id, name, size_bytes, mime_type, added_by_kind
    ) values (
      ${ATTACHMENT_ID}, 'example', 'example-1', ${FILE_ID}, 'receipt.pdf',
      ${CONTENT.length}, 'application/pdf', 'broccoli_itself'
    )
  `);
}

async function insertAttachmentWithoutHash(
  orm: Awaited<ReturnType<typeof connectDatabase>>["orm"],
) {
  await orm.execute(sql`
    insert into files (id, content, mime_type)
    values (${OTHER_FILE_ID}, decode(${CONTENT.toString("hex")}, 'hex'), 'application/pdf')
  `);
  await orm.execute(sql`
    insert into record_attachments (
      record_type, record_id, file_id, name, size_bytes, mime_type, added_by_kind, sha256
    ) values (
      'example', 'example-1', ${OTHER_FILE_ID}, 'other.pdf',
      ${CONTENT.length}, 'application/pdf', 'broccoli_itself', null
    )
  `);
}

async function consentColumns(orm: Awaited<ReturnType<typeof connectDatabase>>["orm"]) {
  const { rows } = await orm.execute<{ column_name: string }>(sql`
    select column_name from information_schema.columns
    where table_schema = 'public'
      and table_name = 'instance'
      and column_name = 'ai_receipt_reading_allowed_at'
  `);
  return rows;
}

async function emptyDatabase() {
  const db = await createEmptyTestDatabase(run);
  onTestFinished(() => db.drop());
  const database = connectDatabase(db.url, createLogger("silent"));
  onTestFinished(() => database.close());
  return database;
}
