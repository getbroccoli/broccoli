import { createFileRoute } from "@tanstack/react-router";

import { DocumentCategorySettings } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/documents")({
  component: DocumentCategorySettings,
});
