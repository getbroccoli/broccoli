import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { CustomFieldStack } from "@/features/settings";

export const Route = createFileRoute("/_authenticated/settings/custom-fields/new")({
  component: function NewCustomFieldPage() {
    const navigate = useNavigate();
    const search = Route.useSearch();
    return (
      <CustomFieldStack
        fieldId={null}
        onClose={() => void navigate({ to: "/settings/custom-fields", search })}
      />
    );
  },
});
