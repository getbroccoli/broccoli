import { readFileSync } from "node:fs";

import express from "express";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { EventHandlers } from "@getbroccoli/sdk/events";
import { readSdl } from "@getbroccoli/sdk/graphql";
import type { JobHandlers } from "@getbroccoli/sdk/jobs";
import type { CompanyCurrency } from "@getbroccoli/sdk/money";
import type { Records, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import type { AgentSecurityResolver } from "../agentAccess";
import type { FileOperation } from "../files";
import type { Resolvers } from "../graphql";
import type { SecurityResolver } from "../security";
import {
  createCommitFieldSave,
  createLeftoverAttachmentService,
  createRecordAttachmentService,
  createRecordCloneService,
  createRecordColourService,
  createRecordExportFormatService,
  createRecordFieldSaveOfManyService,
  createRecordHistoryReaderService,
  createRecordCreateService,
  createRecordImportService,
  createRecordPortService,
  deleteLeftoverAttachmentsJob,
  type ReadEmployeeNames,
  type ReadEmployeesByUser,
  type ReadLabels,
  type RecordAttachmentHandleDependencies,
  type RecordImportInputs,
} from "./app";
import type { RecordExportFormats } from "./domain";
import { causeResolvers, createResolvers, withRecordExports } from "./graphql";
import { recordAttachmentsRouter, recordExportRouter, recordImportRouter } from "./http";
import { type RecordFileServices, recordFileOperations } from "./recordFileOperations";

// Public values.
export {
  AttachmentLinkRefused,
  createCommitFieldSave,
  createLeftoverAttachmentService,
  createRecordAttachmentLinkService,
  createRecordAttachmentService,
  createRecordCloneService,
  createRecordHistoryReaderService,
  createRecordHistoryService,
  createReceiptReadService,
  createRecordCreateService,
  createRecordImportService,
  createRecordPortService,
  createRecordsHandle,
  createWriteModeService,
  describeDetails,
  MAX_RECORD_READ_IDS,
  mayCreateSome,
  recordExportReset,
  recordProcessActions,
  withFormulaFields,
} from "./app";
export {
  assertRecordFilterCount,
  changeReasonSchema,
  checkHistoryCauses,
  checkRecordExports,
  checkRecordPorts,
  declaresField,
  editableFieldsOf,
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
  recordFacts,
  recordRefusalDetails,
  recordValueDetails,
  registrationOf,
  takesWritableCustomFields,
  withPortReferences,
  withReasonGuard,
} from "./domain";

// Public types.
export type { HistoryCauseModule, RecordExportFormats } from "./domain";
export type {
  AttachmentDownload,
  ReceiptReadDependencies,
  ReceiptReadService,
  LoadedRecord,
  PastExport,
  ReadEmployeeNames,
  ReadEmployeesByUser,
  ReadLabels,
  RecordAttachmentLinkDependencies,
  RecordAttachmentLinkService,
  RecordAttachmentService,
  RecordAttachmentServiceDependencies,
  RecordChanged,
  RecordAttachmentHandleDependencies,
  RecordExportFormat,
  RecordExportPreview,
  RecordFieldSaveService,
  RecordHistoryReaderService,
  RecordImportDependencies,
  RecordImportInputs,
  RecordImportService,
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
 * The shared record capabilities in the API: the history types, the `recordHistory` query,
 * cloning, export and import, for each record type the modules register.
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
  imports: RecordImportInputs,
  formats: RecordExportFormats,
): RecordsManifest {
  const shared = { orm, registry, transact, logger };
  const reader = createRecordHistoryReaderService(orm, registry);
  const port = createRecordPortService(registry, {
    readEmployeeNames,
    exportRecords: { readEmployeesByUser, readLabels, reader, logger },
  });
  const creates = createServiceFor(registry, attachments, imports);
  const files = {
    registry,
    attachments: createRecordAttachmentService({ orm, registry, ...attachments }),
    imports: createRecordImportService({ ...shared, creates, companyCurrency, ...imports }),
    port,
    exportFormats: createRecordExportFormatService({ ...shared, formats }),
  };
  const commitFieldSave = createCommitFieldSave({ registry, saveField, transact, logger });
  const resolvers = createResolvers(registry, {
    reader,
    cloner: createRecordCloneService(shared),
    port,
    attachments: files.attachments,
    readEmployeesByUser,
    createRecord: (ctx, record) => transact((tx) => creates.create(ctx, tx, record)),
    commitFieldSave,
    fieldSavesOfMany: createRecordFieldSaveOfManyService({ commitFieldSave, port, logger }),
    colours: createRecordColourService(shared),
    companyCurrency,
  });
  return {
    name: "records",
    typeDefs: readSdl(import.meta.url, "./graphql/schema.graphql", readFileSync),
    events: logCheckedDeletes(logger),
    jobs: leftoverJobs({ ...shared, attachments: files.attachments }),
    resolvers: {
      ...withRecordExports(resolvers, files.exportFormats),
      ...causeResolvers(historyCauseLabels),
    },
    router: (resolveSecurity, _publicOrigin, resolveAgentSecurity) =>
      recordsRouter({ ...files, logger }, resolveSecurity, resolveAgentSecurity),
    fileOperations: () => recordFileOperations(files),
  };
}

interface RecordsManifest {
  name: string;
  typeDefs: string;
  resolvers: Resolvers;
  events: EventHandlers;
  jobs: JobHandlers;
  router: (
    resolveSecurity: SecurityResolver,
    publicOrigin: (request: express.Request) => Promise<string>,
    resolveAgentSecurity: AgentSecurityResolver,
  ) => express.Router;
  fileOperations: () => readonly FileOperation[];
}

/** Creates records for pages and imports, with the rights every other write is checked against. */
function createServiceFor(
  registry: RecordTypeRegistry,
  { logger, securityForWrite }: RecordAttachmentHandleDependencies,
  { employees }: RecordImportInputs,
) {
  return createRecordCreateService({
    recordTypes: () => registry,
    employees,
    logger,
    securityForWrite,
  });
}

/** The browser's routes that take or give a record's file. */
function recordsRouter(
  { attachments, imports, logger, ...exports }: RecordFileServices & { logger: Logger },
  resolveSecurity: SecurityResolver,
  resolveAgentSecurity: AgentSecurityResolver,
): express.Router {
  return express
    .Router()
    .use(recordAttachmentsRouter(attachments, resolveSecurity, resolveAgentSecurity, logger))
    .use(recordExportRouter(exports, resolveSecurity))
    .use(recordImportRouter(imports, resolveSecurity));
}

function logCheckedDeletes(logger: Logger): EventHandlers {
  return {
    "records.changed": ({ recordType, recordId, checkedDelete }) => {
      if (checkedDelete) {
        logger.info({ recordType, recordId, outcome: "deleted" }, "Record deleted");
      }
      return Promise.resolve();
    },
  };
}

function leftoverJobs(
  dependencies: Parameters<typeof createLeftoverAttachmentService>[0],
): JobHandlers {
  return deleteLeftoverAttachmentsJob({
    leftovers: createLeftoverAttachmentService(dependencies),
    logger: dependencies.logger,
  });
}
