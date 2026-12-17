import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { Records, RecordTypeRegistry, TrustedRecords } from "@getbroccoli/sdk/records";

import { isUserAuthor } from "../domain";
import {
  createRecordAttachmentService,
  type RecordAttachmentService,
  type RecordAttachmentServiceDependencies,
} from "./recordAttachmentService";
import { createRecordDeleteService } from "./recordDeleteService";
import { createRecordFieldSaveService } from "./recordFieldSaveService";
import {
  createRecordHistoryReaderService,
  type VisibleHistoryLine,
} from "./recordHistoryReaderService";
import { createRecordHistoryService } from "./recordHistoryService";
import { describeRecords } from "./recordDescriptions";
import { createWriteModeService } from "./writeModeService";

/** The employee linked to each of these users, by user id, for naming a history line's author. */
export type ReadEmployeesByUser = (
  userIds: readonly string[],
) => Promise<Map<string, { employeeId: string; name: string }>>;

/** What record attachments need from the composition root; the store and type registry come from the handle. */
export type RecordAttachmentHandleDependencies = Omit<
  RecordAttachmentServiceDependencies,
  "orm" | "registry"
>;

/** The label operations core connects once the module registrations are known. */
interface RecordLabels extends Pick<Records, "listLabels" | "setLabels"> {
  setTrusted(
    tx: Tx,
    ...args: Parameters<TrustedRecords["setLabels"]>
  ): ReturnType<TrustedRecords["setLabels"]>;
  deleteLabels(tx: Tx, ...args: Parameters<TrustedRecords["deleteLabels"]>): Promise<void>;
}

/**
 * The records handle other modules receive: history, with what the caller may not read hidden,
 * write modes, field writes, attachments and labels checked against the record. The registry is
 * read on each call, as it holds the record types of modules built after the handle.
 */
export function createRecordsHandle(
  orm: Orm,
  recordTypes: () => RecordTypeRegistry,
  attachments: RecordAttachmentHandleDependencies,
  setFields: Records["setFields"],
  employees: Employees,
  labels: () => RecordLabels,
  readEmployeesByUser: ReadEmployeesByUser,
): Records {
  const history = createRecordHistoryService();
  const { securityForWrite } = attachments;
  const fieldSaves = createRecordFieldSaveService({
    recordTypes,
    employees,
    logger: attachments.logger,
    securityForWrite,
  });
  const { writeModes, requireCreate } = createWriteModeService();
  // A new service each call, so it reads the record types registered after the handle was built.
  const attachmentService = () =>
    createRecordAttachmentService({ orm, registry: recordTypes(), ...attachments });
  const deleteAttachments: RecordAttachmentService["deleteForRecords"] = (tx, recordType, ids) =>
    attachmentService().deleteForRecords(tx, recordType, ids);
  const deleteLabels: RecordLabels["deleteLabels"] = (...args) => labels().deleteLabels(...args);
  return {
    // The registry is read now, so a record type registered after the handle is described too.
    describe: (ctx, recordType, ids) =>
      describeRecords(ctx, recordTypes(), employees, recordType, ids),
    // Hidden as GraphQL hides them, so a module reads no value its caller may not.
    readHistory: async (ctx, recordType, recordId, args) => {
      const reader = createRecordHistoryReaderService(orm, recordTypes());
      const page = await reader.readHistory(ctx, recordType, recordId, args);
      const lines = await withAuthorEmployees(
        await reader.hideOutOfScopeReferences(
          ctx,
          page.edges.map(({ node }) => node),
        ),
        readEmployeesByUser,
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
      deleteLabels,
      logger: attachments.logger,
      securityForWrite,
    }),
    securityForWrite,
    setFields,
    listAttachments: (ctx, recordType, recordIds) =>
      attachmentService().listMany(ctx, recordType, recordIds),
    attachmentUploadLink: (ctx, input) => attachmentService().attachmentUploadLink(ctx, input),
    listLabels: (...args) => labels().listLabels(...args),
    setLabels: (...args) => labels().setLabels(...args),
    trusted: (tx) => ({
      appendHistory: (ctx, append) => history.append(ctx, tx, append),
      purgeHistory: (recordType) => history.purge(tx, recordType),
      addAttachment: (ctx, input) => attachmentService().addTrusted(ctx, tx, input),
      deleteAttachments: (recordType, recordIds) => deleteAttachments(tx, recordType, recordIds),
      setLabels: (...args) => labels().setTrusted(tx, ...args),
      deleteLabels: (...args) => deleteLabels(tx, ...args),
    }),
  };
}

/** The lines with each user-made change's employee looked up, once for the page. */
async function withAuthorEmployees(
  lines: readonly VisibleHistoryLine[],
  readEmployeesByUser: ReadEmployeesByUser,
): Promise<VisibleHistoryLine[]> {
  const userIds = [
    ...new Set(
      lines.flatMap(({ author }) => (isUserAuthor(author.kind) && author.id ? [author.id] : [])),
    ),
  ];
  const employees = userIds.length
    ? await readEmployeesByUser(userIds)
    : new Map<string, { employeeId: string }>();
  return lines.map((line) => ({
    ...line,
    author: {
      ...line.author,
      employeeId:
        isUserAuthor(line.author.kind) && line.author.id
          ? (employees.get(line.author.id)?.employeeId ?? null)
          : null,
    },
  }));
}
