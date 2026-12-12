import type { Orm } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { Records, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import {
  createRecordAttachmentService,
  type RecordAttachmentService,
  type RecordAttachmentServiceDependencies,
} from "./recordAttachmentService";
import { createRecordDeleteService } from "./recordDeleteService";
import { createRecordFieldSaveService } from "./recordFieldSaveService";
import { createRecordHistoryReaderService } from "./recordHistoryReaderService";
import { createRecordHistoryService } from "./recordHistoryService";
import { createWriteModeService } from "./writeModeService";

/** What record attachments need from the composition root; the store and type registry come from the handle. */
export type RecordAttachmentHandleDependencies = Omit<
  RecordAttachmentServiceDependencies,
  "orm" | "registry"
>;

/**
 * The records handle other modules receive: history, with what the caller may not read hidden,
 * write modes, field writes and attachments checked against the record. `recordTypes` is read on
 * each attachment read or write, as it holds the record types of modules built after the handle.
 */
export function createRecordsHandle(
  orm: Orm,
  recordTypes: () => RecordTypeRegistry,
  attachments: RecordAttachmentHandleDependencies,
  setFields: Records["setFields"],
  employees: Employees,
): Records {
  const history = createRecordHistoryService();
  const fieldSaves = createRecordFieldSaveService({
    recordTypes,
    employees,
    logger: attachments.logger,
  });
  const { writeModes, requireCreate } = createWriteModeService();
  // A new service each call, so it reads the record types registered after the handle was built.
  const attachmentService = () =>
    createRecordAttachmentService({ orm, registry: recordTypes(), ...attachments });
  const deleteAttachments: RecordAttachmentService["deleteForRecords"] = (tx, recordType, ids) =>
    attachmentService().deleteForRecords(tx, recordType, ids);
  return {
    // Hidden as GraphQL hides them, so a module reads no value its caller may not.
    readHistory: async (ctx, recordType, recordId, args) => {
      const reader = createRecordHistoryReaderService(orm, recordTypes());
      const page = await reader.readHistory(ctx, recordType, recordId, args);
      const lines = await reader.hideOutOfScopeReferences(
        ctx,
        page.edges.map(({ node }) => node),
      );
      return {
        ...page,
        edges: page.edges.map((edge, index) => ({ ...edge, node: lines[index]! })),
      };
    },
    writeModes,
    requireCreate,
    saveField: fieldSaves.saveField,
    saveFields: fieldSaves.saveFields,
    delete: createRecordDeleteService({
      recordTypes,
      deleteAttachments,
      logger: attachments.logger,
    }),
    setFields,
    listAttachments: (ctx, recordType, recordIds) =>
      attachmentService().listMany(ctx, recordType, recordIds),
    attachmentUploadLink: (ctx, input) => attachmentService().attachmentUploadLink(ctx, input),
    trusted: (tx) => ({
      appendHistory: (ctx, append) => history.append(ctx, tx, append),
      purgeHistory: (recordType) => history.purge(tx, recordType),
      addAttachment: (ctx, input) => attachmentService().addTrusted(ctx, tx, input),
      deleteAttachments: (recordType, recordIds) => deleteAttachments(tx, recordType, recordIds),
    }),
  };
}
