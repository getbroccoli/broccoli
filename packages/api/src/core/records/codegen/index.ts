/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  RecordAttachment: "@getbroccoli/sdk/records#RecordAttachment as RecordAttachmentModel",
  RecordAttachments: "./core/records#RecordAttachmentsView",
  RecordChange: "@getbroccoli/sdk/records#HistoryLine",
  RecordChangeAuthor: "@getbroccoli/sdk/records#HistoryAuthor",
  AnyRecord: "./core/records#LoadedRecord",
  RecordRowConnection: "./core/records#RecordListPage",
  RecordRow: "./core/records#RecordRow as RecordRowModel",
  RecordGroup: "./core/records#RecordGroupRow",
  RecordTypeDescription: "./core/records#RecordTypeDescription as RecordTypeDescriptionModel",
  FieldDescriptionInfo: "@getbroccoli/sdk/records#FieldDescription",
  RecordExportFormat: "./core/records#RecordExportFormat as RecordExportFormatModel",
  RecordExportInput: "@getbroccoli/sdk/records#RecordExportInput as RecordExportInputModel",
  RecordExportPreview: "./core/records#RecordExportPreview as RecordExportPreviewModel",
  RecordExportProblem: "@getbroccoli/sdk/records#RecordExportProblem as RecordExportProblemModel",
  PastRecordExport: "./core/records#PastExport",
  RecordsMutations: "Record<PropertyKey, never>",
};
