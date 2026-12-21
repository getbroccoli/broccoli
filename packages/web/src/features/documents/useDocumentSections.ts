import { useQuery } from "@getbroccoli/web-sdk/data";

import { CompanyDocumentsDocument, EmployeeDocumentsDocument } from "@/__generated__/graphql";

import type { DocumentCategorySection, DocumentSubject } from "./cache";

/**
 * An employee's or the company's categories with their folders, for a dialog opened where only
 * one document is at hand, such as the All documents list; the cache answers when a section is open.
 */
export function useDocumentSections(
  subject: DocumentSubject,
): readonly DocumentCategorySection[] | undefined {
  const employee = useQuery(EmployeeDocumentsDocument, {
    variables: { id: subject?.id ?? "" },
    skip: !subject,
  });
  const company = useQuery(CompanyDocumentsDocument, { skip: Boolean(subject) });
  return subject
    ? employee.data?.employee?.documents?.categories
    : company.data?.companyDocuments?.categories;
}
