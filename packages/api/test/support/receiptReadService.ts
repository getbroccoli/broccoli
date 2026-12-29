import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { JobName, JobQueue } from "@getbroccoli/sdk/jobs";

import { createReceiptReadService, type ReceiptReadService } from "../../src/core/records";
import { createLogger } from "../../src/core/logger";
import { aiSettings } from "./services";
import { domainEvents } from "./domainEvents";
import { fileStorage } from "./statelessServices";
import { recordAttachmentService } from "./recordAttachmentService";
import { sharedExampleRegistration } from "./exampleRecord";
import { PNG } from "./images";
import { SYSTEM } from "./testSecurityContext";

/** The receipt read service on `orm` with a recording queue and observed domain events. */
export function receiptReadService(
  orm: Orm,
  url: string,
  options: { mode?: "self_hosted" | "managed" } = {},
): {
  service: ReceiptReadService;
  settings: ReturnType<typeof aiSettings>;
  queue: ReturnType<typeof recordingQueue>;
  observed: ReturnType<typeof domainEvents>;
} {
  const observed = domainEvents(orm);
  const settings = aiSettings(orm, { ...options, url });
  const queue = recordingQueue();
  const service = createReceiptReadService({
    orm,
    transact: observed.transact,
    logger: createLogger("silent"),
    jobs: queue.queue,
    files: fileStorage,
    aiSettings: settings,
  });
  return { service, settings, queue, observed };
}

/** Adds an attachment to the shared example record through the real attachment service. */
export async function addReceiptAttachment(
  orm: Orm,
  transact: Transact,
  { name = "receipt.png", bytes = PNG }: { name?: string; bytes?: Buffer } = {},
): Promise<string> {
  const registry = {
    example: sharedExampleRegistration(
      new Map([
        ["shared", "true"],
        ["unshared", "false"],
      ]),
      new Map(),
    ),
  };
  const attachments = recordAttachmentService(orm, registry);
  const added = await transact((tx) =>
    attachments.addTrusted(SYSTEM, tx, {
      recordType: "example",
      recordId: "shared",
      name,
      bytes,
    }),
  );
  return added.id;
}

function recordingQueue() {
  const sent: { name: JobName; payload: unknown }[] = [];
  const queue: JobQueue = {
    send: (_tx, name, payload) => {
      sent.push({ name, payload });
      return Promise.resolve();
    },
  };
  return { queue, sent };
}
