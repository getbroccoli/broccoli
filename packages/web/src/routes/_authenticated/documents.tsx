import { createFileRoute, stripSearchParams } from "@tanstack/react-router";

import {
  DEFAULT_DOCUMENTS_LIST_SEARCH,
  DocumentsPage,
  documentsListSearch,
} from "@/features/documents";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

export const Route = createFileRoute("/_authenticated/documents")({
  validateSearch: documentsListSearch,
  search: { middlewares: [stripSearchParams(DEFAULT_DOCUMENTS_LIST_SEARCH)] },
  component: () => (
    <>
      <PageHeader title={t("documents.page.title")} />
      <DocumentsPage />
    </>
  ),
});
