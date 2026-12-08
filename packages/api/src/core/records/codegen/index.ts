/** Resolver parent types for codegen; paths are relative to `src/resolvers.gen.ts`. */
export const codegenMappers = {
  RecordAttachment: "@broccoli/sdk/records#RecordAttachment as RecordAttachmentModel",
  RecordAttachments: "./core/records#RecordAttachmentsView",
  RecordChange: "@broccoli/sdk/records#HistoryLine",
  RecordChangeAuthor: "@broccoli/sdk/records#HistoryAuthor",
  AnyRecord: "./core/records#LoadedRecord",
  RecordRow: "./core/records#RecordRow as RecordRowModel",
  RecordTypeDescription: "./core/records#RecordTypeDescription as RecordTypeDescriptionModel",
  FieldDescriptionInfo: "@broccoli/sdk/records#FieldDescription",
  RecordsMutations: "Record<PropertyKey, never>",
};
