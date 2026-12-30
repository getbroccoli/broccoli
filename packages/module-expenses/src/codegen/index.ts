/** Resolver parent types for codegen; paths are relative to `graphql/resolvers.gen.ts`. */
export const codegenMappers = {
  // A mutation namespace holds no data; its field resolves to an empty object.
  ExpensesMutations: "Record<PropertyKey, never>",
  Expense: "../app#ExpenseView as ExpenseModel",
  ExpenseLine: "../app#LineView as ExpenseLineModel",
  UnconvertedReceipt: "../app#UnconvertedView as UnconvertedReceiptModel",
  UnconvertedReceiptLine: "../app#UnconvertedLineView as UnconvertedReceiptLineModel",
  ExpenseClaim: "../app#ClaimView as ExpenseClaimModel",
  ExpenseCategory: "../app#ExpenseCategory as ExpenseCategoryModel",
  ExpenseSettings: "../app#ExpenseSettingsModel",
  ExpenseMoney: "@getbroccoli/sdk/money#Money as ExpenseMoneyModel",
  MileageJourney: "../app#MileageJourneyView as MileageJourneyModel",
  MileageDistance: "../app#MileageDistanceView as MileageDistanceModel",
  MileageQuote: "../app#MileageQuoteView as MileageQuoteModel",
  MileageQuoteLine: "../app#MileageQuoteLineView as MileageQuoteLineModel",
  MileageRate: "../app#MileageRateView as MileageRateModel",
  PerDiemTrip: "../app#PerDiemTripView as PerDiemTripModel",
  PerDiemQuote: "../app#PerDiemQuoteView as PerDiemQuoteModel",
  PerDiemQuoteLine: "../app#PerDiemQuoteLineView as PerDiemQuoteLineModel",
  PerDiemQuotePart: "../app#PerDiemQuotePartView as PerDiemQuotePartModel",
  PerDiemPlace: "../db#StoredPerDiemRate as PerDiemPlaceModel",
  PerDiemSettings: "../db#StoredPerDiemSettings as PerDiemSettingsModel",
  ExpenseReceiptHighlight: "../app#ReceiptHighlightView as ExpenseReceiptHighlightModel",
  // The history the records host returns, as the SDK describes it.
  RecordChange: "@getbroccoli/sdk/records#HistoryLine",
  RecordChangeAuthor: "@getbroccoli/sdk/records#HistoryAuthor",
};
