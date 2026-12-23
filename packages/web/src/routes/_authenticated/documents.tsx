import { createFileRoute, redirect, stripSearchParams } from "@tanstack/react-router";

import {
  DEFAULT_DOCUMENTS_LIST_SEARCH,
  DocumentsNotSetUp,
  DocumentsPage,
  documentsListSearch,
  readDocumentSetup,
} from "@/features/documents";
import { t } from "@/i18n";
import { PageHeader } from "@/shell";

export const Route = createFileRoute("/_authenticated/documents")({
  validateSearch: documentsListSearch,
  search: { middlewares: [stripSearchParams({ ...DEFAULT_DOCUMENTS_LIST_SEARCH, filter: [] })] },
  loader: async ({ context }) => {
    const { isSetUp, canSetUp } = await readDocumentSetup(context.apolloClient);
    if (!isSetUp && canSetUp) throw redirect({ to: "/documents/setup", replace: true });
    return { isSetUp };
  },
  component: function DocumentsRoute() {
    const { isSetUp } = Route.useLoaderData();
    if (!isSetUp) {
      return (
        <>
          <PageHeader title={t("documents.page.title")} />
          <DocumentsNotSetUp />
        </>
      );
    }
    return (
      <DocumentsPage
        header={(tabs) => <PageHeader title={t("documents.page.title")} tabs={tabs} />}
      />
    );
  },
});
