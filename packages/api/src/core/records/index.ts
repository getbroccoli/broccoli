import { readFileSync } from "node:fs";

import express from "express";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { EventHandlers } from "@getbroccoli/sdk/events";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { CompanyCurrency } from "@getbroccoli/sdk/money";
import type { Records, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import type { AgentSecurityResolver } from "../agentAccess";
import type { Resolvers } from "../graphql";
import type { SecurityResolver } from "../security";
import {
  createRecordAttachmentService,
  createRecordCloneService,
  createRecordFieldSaveOfManyService,
  createRecordHistoryReaderService,
  createRecordPortService,
  type ReadEmployeeNames,
  type ReadEmployeesByUser,
  type ReadLabels,
  type RecordAttachmentHandleDependencies,
} from "./app";
import { causeResolvers, createResolvers } from "./graphql";
import { recordAttachmentsRouter, recordExportRouter } from "./http";

// Public values.
export {
  AttachmentLinkRefused,
  createRecordAttachmentLinkService,
  createRecordAttachmentService,
  createRecordCloneService,
  createRecordHistoryReaderService,
  createRecordHistoryService,
  createRecordPortService,
  createRecordsHandle,
  createWriteModeService,
  MAX_RECORD_READ_IDS,
  recordProcessActions,
} from "./app";
export {
  assertRecordFilterCount,
  changeReasonSchema,
  checkHistoryCauses,
  checkRecordPorts,
  editableFieldsOf,
  EXPORT_MAX_ROWS,
  EXPORT_TOO_MANY_ROWS_MESSAGE,
  ExportTooManyRowsError,
  historyCausesOf,
  MAX_RECORD_PORT_FIELDS,
  MAX_RECORD_PORT_FILTER_VALUES,
  moduleOfRecordType,
  parseChangeReason,
  parseRecordListArgs,
  type RecordFieldFilterInput,
  permissionObjectOf,
  readableAmong,
  readableChanges,
  readableRecordValue,
  RECORD_EXPORT_CREATED_BY,
  recordFacts,
  recordRefusalDetails,
  recordValueDetails,
  registrationOf,
  takesWritableCustomFields,
  withPortReferences,
  withReasonGuard,
} from "./domain";

// Public types.
export type { HistoryCauseModule } from "./domain";
export type {
  AttachmentDownload,
  LoadedRecord,
  ReadEmployeeNames,
  ReadEmployeesByUser,
  ReadLabels,
  RecordAttachmentLinkDependencies,
  RecordAttachmentLinkService,
  RecordAttachmentService,
  RecordAttachmentServiceDependencies,
  RecordChanged,
  RecordAttachmentHandleDependencies,
  RecordExportInput,
  RecordExportResult,
  RecordFieldSaveService,
  RecordHistoryReaderService,
  RecordListPage,
  RecordPortDependencies,
  RecordPortService,
  RecordRow,
  RecordTypeChanges,
  RecordTypeDescription,
} from "./app";
export type { RecordAttachmentsView } from "./graphql";
export type { RecordGroupRow } from "./domain";

/**
 * The shared record capabilities in the API: the history types, the `recordHistory` query and
 * cloning, for each record type the modules register.
 */
export function recordsManifest(
  { orm, transact, logger }: { orm: Orm; transact: Transact; logger: Logger },
  registry: RecordTypeRegistry,
  attachments: RecordAttachmentHandleDependencies,
  readEmployeesByUser: ReadEmployeesByUser,
  readEmployeeNames: ReadEmployeeNames,
  readLabels: ReadLabels,
  saveField: Records["saveField"],
  historyCauseLabels: Readonly<Record<string, string>>,
  companyCurrency: CompanyCurrency,
): {
  name: string;
  typeDefs: string;
  resolvers: Resolvers;
  events: EventHandlers;
  router: (
    resolveSecurity: SecurityResolver,
    publicOrigin: (request: express.Request) => Promise<string>,
    resolveAgentSecurity: AgentSecurityResolver,
  ) => express.Router;
} {
  const attachmentService = createRecordAttachmentService({ orm, registry, ...attachments });
  const reader = createRecordHistoryReaderService(orm, registry);
  const port = createRecordPortService(registry, {
    readEmployeeNames,
    exportRecords: { readEmployeesByUser, readLabels, reader, logger },
  });
  return {
    name: "records",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    events: {
      "records.changed": ({ recordType, recordId, checkedDelete }) => {
        if (checkedDelete) {
          logger.info({ recordType, recordId, outcome: "deleted" }, "Record deleted");
        }
        return Promise.resolve();
      },
    },
    resolvers: {
      ...createResolvers(registry, {
        reader,
        cloner: createRecordCloneService({ orm, transact, logger, registry }),
        port,
        attachments: attachmentService,
        readEmployeesByUser,
        saveField,
        transact,
        fieldSavesOfMany: createRecordFieldSaveOfManyService({ saveField, transact, port, logger }),
        companyCurrency,
      }),
      ...causeResolvers(historyCauseLabels),
    },
    router: (resolveSecurity, _publicOrigin, resolveAgentSecurity) =>
      express
        .Router()
        .use(
          recordAttachmentsRouter(attachmentService, resolveSecurity, resolveAgentSecurity, logger),
        )
        .use(recordExportRouter(port, resolveSecurity)),
  };
}
