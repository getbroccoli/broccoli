import { createFileRoute, redirect } from "@tanstack/react-router";

import { DocumentCategorySettings } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/documents")({
  beforeLoad: ({ context: { me } }) => {
    if (!me.operations.includes("documents.MANAGE_CATEGORIES") || me.actingAs)
      throw redirect({ to: "/settings", replace: true });
  },
  component: DocumentCategorySettings,
});
